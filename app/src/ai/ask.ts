import { useApp } from '../app/store'
import { today } from '../core/date'
import { callAI, type CallDeps } from './client'
import { isCloudConfigured } from './cloudConfig'
import type { ChatMessage } from './types'

type Opts = Partial<Pick<CallDeps, 'timeoutMs' | 'jsonMode' | 'maxTokens' | 'estOut' | 'onPartial' | 'fetch' | 'signal'>>

const usage = () => useApp.getState().usage

export const aiDeps = (o: Opts = {}): CallDeps => ({ today: today(), usage, record: useApp.getState().recordUsage, ...o })

export const askJSON = <T = Record<string, unknown>>(prompt: string | ChatMessage[], o?: Opts) =>
  callAI(useApp.getState().ai, typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt, { ...aiDeps(o), json: true }) as Promise<T>

export const aiErr = (e: unknown, fallback: string) => {
  const { code, status } = (e || {}) as { code?: string; status?: number }
  if (code === 'quota') return 'AI 额度已满'
  if (code === 'insecure-url') return '远端接口须使用 HTTPS'
  if (code === 'no-key') return '尚未配置云服务，请在设置中填写你自己的 WorkBuddy 云服务配置'
  if (code === 'http' && (status === 401 || status === 403)) return '云服务未授权：请确认配置属于你自己的应用，网页版访问域名需与发布域名一致'
  if (code === 'timeout') return 'AI 请求超时，请重试'
  return fallback
}

export function requireKey() {
  const s = useApp.getState()
  if (s.ai.provider === 'workbuddy' ? isCloudConfigured() : !!s.ai.apiKey) return true
  s.say(s.ai.provider === 'workbuddy' ? '请先在设置中配置你自己的云服务' : '请先在设置中配置 AI 接口')
  useApp.setState({ settingsOpen: true })
  return false
}
