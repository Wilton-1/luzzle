import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk'
import { AI_TIMEOUT_MS, accountedUsage, extractJSON, extractPartialJSON, reservedInput, type CallDeps } from './client'
import { isCloudConfigured, readCloudConfig, type CloudConfig } from './cloudConfig'
import { desktop } from '../core/desktop'
import { estTokens } from './pricing'
import { AIError, type AIConfig, type ChatMessage } from './types'

const SYSTEM = '你是英语语境词汇学习助手。严格按照用户要求的格式输出，不要编造词源或例句；输出中不要包含额外解释。'

export interface CloudModel {
  id: string
  name?: string
  disabled?: boolean
  enabled?: boolean
}

type Cloud = ReturnType<typeof createWorkBuddyCloud>

let client: Cloud | undefined
let clientKey = ''
let modelsPromise: Promise<CloudModel[]> | undefined
const pending = new WeakMap<CallDeps['usage'], number>()

const configKey = (c: CloudConfig) => `${c.endpoint}|${c.publishableKey}`

/** Discard the cached client/models when the user changes their cloud config. */
export const resetCloudClient = (): void => {
  client = undefined
  modelsPromise = undefined
}

const cloud = (): Cloud => {
  if (!isCloudConfigured()) throw new AIError('no-key', '尚未配置云服务，请在设置中填写你自己的 WorkBuddy 云服务配置', 403)
  const cfg = readCloudConfig()
  if (!client || clientKey !== configKey(cfg)) {
    // Desktop runs on app://luzzle; adapt Origin/CORS only for the endpoint
    // the current user configured, and only for /.cloud/ requests.
    desktop?.setCloudOrigin?.(new URL(cfg.endpoint).origin)
    client = createWorkBuddyCloud({
      endpoint: cfg.endpoint,
      oauthRelayBaseUrl: cfg.oauthRelayBaseUrl,
      publishableKey: cfg.publishableKey,
    })
    clientKey = configKey(cfg)
    modelsPromise = undefined
  }
  return client
}

export const listCloudModels = (): Promise<CloudModel[]> => {
  if (!modelsPromise) {
    modelsPromise = cloud()
      .llm.models.list()
      .then((items) => (items as CloudModel[]).filter((m) => m && m.disabled !== true && m.enabled !== false))
      .catch((e: unknown) => {
        modelsPromise = undefined
        throw e
      })
  }
  return modelsPromise
}

/** Live connection check used by the desktop settings entry. */
export const testCloudConnection = async (): Promise<number> => {
  const items = await cloud().llm.models.list()
  const usable = (items as CloudModel[]).filter((m) => m && m.disabled !== true && m.enabled !== false)
  if (!usable.length) throw new AIError('format', '当前应用暂无可用模型')
  return usable.length
}

const resolveModel = async (preferred: string): Promise<string> => {
  const models = await listCloudModels()
  if (!models.length) throw new AIError('format', '当前应用暂无可用模型')
  return (preferred && models.find((m) => m.id === preferred)?.id) || models.find((m) => m.id === 'hy4flash-free')?.id || models[0].id
}

const withSystem = (messages: ChatMessage[]): ChatMessage[] =>
  messages.length && messages[0].role === 'system' ? messages : [{ role: 'system', content: SYSTEM }, ...messages]

const mapError = (e: unknown, cancelled: boolean, timedOut: boolean): AIError => {
  if (e instanceof AIError) return e
  if (cancelled) return new AIError('cancelled')
  if (timedOut) return new AIError('timeout')
  const err = e as { error?: { code?: string; message?: string }; message?: string }
  const code = String(err?.error?.code || '')
  const msg = String(err?.error?.message || err?.message || '模型服务暂时不可用')
  if (code.startsWith('quota_')) return new AIError('quota', 'AI 额度已满，请稍后再试')
  if (code.startsWith('auth_')) return new AIError('http', '云服务未授权：请确认使用的是自己发布的应用配置，且访问域名与发布域名一致', 403)
  if (code.startsWith('request_')) return new AIError('format', msg)
  if (code.startsWith('gateway_') || code.startsWith('model_') || code.startsWith('internal_')) return new AIError('network', msg)
  return new AIError('network', msg)
}

export async function callCloudAI<T>(cfg: AIConfig, messages: ChatMessage[], deps: CallDeps & { json?: boolean }): Promise<T> {
  if (deps.signal?.aborted) throw new AIError('cancelled')

  const model = await resolveModel(cfg.model)
  const used = accountedUsage(deps)
  const inflight = pending.get(deps.usage) || 0
  if (cfg.dailyLimit > 0 && used.req + inflight >= cfg.dailyLimit) throw new AIError('quota')
  pending.set(deps.usage, inflight + 1)

  const ctrl = new AbortController()
  const signal = deps.signal ? AbortSignal.any([ctrl.signal, deps.signal]) : ctrl.signal
  const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? AI_TIMEOUT_MS)
  let text = ''
  let input = 0
  let output = 0
  try {
    const stream = cloud().llm.chat.completions.create({
      model,
      messages: withSystem(messages),
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0,
      ...(deps.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      ...(deps.maxTokens ? { max_tokens: deps.maxTokens } : {}),
      signal,
    })
    for await (const chunk of stream as AsyncIterable<any>) {
      const delta = chunk?.choices?.[0]?.delta
      const part = typeof delta?.content === 'string' ? delta.content : ''
      if (part) {
        text += part
        if (deps.json && deps.onPartial) {
          const partial = extractPartialJSON(text)
          if (partial) deps.onPartial(partial)
        }
      }
      const usage = chunk?.usage
      if (usage) {
        input = usage.prompt_tokens ?? usage.input_tokens ?? input
        output = usage.completion_tokens ?? usage.output_tokens ?? output
      }
    }
    deps.record({ req: 1, inTok: input || reservedInput(messages), outTok: output || estTokens(text), cost: 0 })
    return (deps.json ? extractJSON(text) : text) as T
  } catch (e) {
    throw mapError(e, !!deps.signal?.aborted, ctrl.signal.aborted)
  } finally {
    clearTimeout(timer)
    pending.set(deps.usage, Math.max(0, (pending.get(deps.usage) || 1) - 1))
  }
}
