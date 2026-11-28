import { useEffect, useRef, useState } from 'react'
import { listCloudModels, resetCloudClient, testCloudConnection, type CloudModel } from '../ai/cloudClient'
import { readCloudConfig, writeCloudConfig, clearCloudConfig, type CloudConfig } from '../ai/cloudConfig'
import { todayOf, type Tally } from '../ai/client'
import type { AIConfig } from '../ai/types'
import { allDocs, demoOn } from '../content/docs'
import { today } from '../core/date'
import { desktop } from '../core/desktop'
import { IS_TEST } from '../core/edition'
import { isAttachedPhrase } from '../learn/pieces'
import { exportBackup, importBackup } from '../storage/persist'
import { useReader } from '../reader/session'
import { STYLES } from '../theme/styles'
import { useApp } from './store'

export function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useApp((x) => x.data)
  const ai = useApp((x) => x.ai)
  const usage = useApp((x) => x.usage)
  const { setAI, setPrefs, resetUsageTotal, update, replace, resetDemo, clearAll, nextDay, resetDay, say } = useApp.getState()
  const [draft, setDraft] = useState<AIConfig>(ai)
  const [models, setModels] = useState<CloudModel[]>([])
  const [modelLoading, setModelLoading] = useState(false)
  const [modelError, setModelError] = useState('')
  const [cloudCheck, setCloudCheck] = useState('')
  const [cloudDraft, setCloudDraft] = useState<CloudConfig>(() => readCloudConfig())
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setDraft(useApp.getState().ai)
    const cfg = readCloudConfig()
    setCloudDraft(cfg)
    resetCloudClient()
    if (!cfg.endpoint || !cfg.publishableKey) {
      setModels([])
      setModelError('尚未配置云服务，请在下方填入你自己的 WorkBuddy 云服务配置')
      setModelLoading(false)
      return
    }
    setModelLoading(true)
    setModelError('')
    void listCloudModels()
      .then(setModels)
      .catch(() => setModelError('模型列表加载失败：请检查网络与云服务配置，或点“检测通道”重试'))
      .finally(() => setModelLoading(false))
  }, [open])

  const ids = Object.keys(data.learn)
  const ph = ids.filter((id) => isAttachedPhrase(data, id)).length
  const day = todayOf(usage, today())
  const selectedModel = draft.model || models[0]?.id || ''
  const dirty = selectedModel !== ai.model
  const saveDraft = () => setAI({ model: selectedModel, price: undefined })
  const closeModal = () => {
    if (dirty) saveDraft()
    onClose()
  }
  const fill = day.req / Math.max(1, ai.dailyLimit)
  const tally = (t: Tally) => `${t.req} 次 · 输入 ${t.inTok.toLocaleString()} / 输出 ${t.outTok.toLocaleString()} tokens`

  const doExport = () => {
    const url = URL.createObjectURL(new Blob([exportBackup(data)], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `luzzle-backup-${today()}.json` })
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    say('已导出')
  }

  const doImport = (f: File | undefined) => {
    if (!f) return
    f.text()
      .then(async (t) => {
        const restored = importBackup(t)
        const before = useApp.getState().data
        if (!window.confirm(`恢复后将替换当前文章和词库。备份中有 ${restored.docs.length} 篇导入文章、${Object.keys(restored.learn).length} 个学习条目。继续恢复？`)) return
        if (Object.keys(restored.learn).length === 0 && Object.keys(before.learn).length > 0 && !window.confirm('备份词库为空，恢复后将清空当前已有的学习记录。确定继续？')) return
        if (!await replace(restored)) return
        const applied = useApp.getState().data
        say('已恢复', () => {
          if (useApp.getState().data !== applied && !window.confirm('撤销恢复也会替换刚才新增的改动。继续？')) return
          void replace(before).then((ok) => ok && say('已撤销恢复'))
        })
      })
      .catch(() => say('无效的备份文件'))
  }

  return (
    <div className={`modal-bg${open ? ' open' : ''}`} id="set-modal" onClick={(e) => e.target === e.currentTarget && closeModal()}>
      <div className="modal" role="dialog" aria-label="设置">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>设置</h3>
          <button className="x-btn" aria-label="关闭" onClick={closeModal}>
            ×
          </button>
        </div>

        <div className="set-sec" style={{ borderTop: 0, paddingTop: 0 }}>
          <h4>视觉风格</h4>
          <div className="style-cards">
            {STYLES.map((st) => (
              <button key={st.id} className={`style-card${data.prefs.style === st.id ? ' on' : ''}`} onClick={() => setPrefs({ style: st.id })}>
                <span className="sw">
                  {st.sw.map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
                <span className="nm">
                  <b>{st.name}</b>
                  <small>{st.sub}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="set-sec">
          <h4>学习节奏</h4>
          <div className="set-row">
            <label className="small mut" style={{ fontWeight: 700 }}>
              每日新词{' '}
              <input
                type="number"
                min={1}
                max={50}
                value={data.caps.newDaily}
                style={{ width: 64 }}
                onChange={(e) => update((d) => ({ ...d, caps: { ...d.caps, newDaily: Math.max(1, Math.min(50, Number(e.target.value) || 10)) } }))}
              />
            </label>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="small mut" style={{ fontWeight: 700 }}>
                新词目标
              </span>
              <div className="seg" role="group" aria-label="新词默认目标">
                {(
                  [
                    ['read', '读懂'],
                    ['use', '会用'],
                  ] as const
                ).map(([g, lb]) => (
                  <button key={g} className={(data.prefs.defaultGoal || 'read') === g ? 'on' : ''} onClick={() => setPrefs({ defaultGoal: g })}>
                    {lb}
                  </button>
                ))}
              </div>
            </div>
            {IS_TEST && (
              <>
                <span className="small mut" style={{ fontWeight: 700, marginLeft: 'auto' }}>
                  今天{' '}
                  <b>
                    {today()}
                    {data.dayOffset ? `（+${data.dayOffset}）` : ''}
                  </b>
                </span>
                <button className="btn alt sm" onClick={nextDay}>
                  模拟次日
                </button>
                <button className="btn alt sm" onClick={resetDay}>
                  回到今天
                </button>
              </>
            )}
          </div>
        </div>

        <div className="set-sec">
          <h4>云服务配置（自带）</h4>
          <div className="small mut" style={{ fontWeight: 700 }}>
            本仓库不含任何人的云服务配置。请在 WorkBuddy 中开通你自己的应用云服务，填入它返回的公开配置；配置只保存在本机，额度归你自己的账号。
          </div>
          <div className="set-row" style={{ width: '100%' }}>
            <input
              className="forge-input"
              aria-label="云服务 Endpoint"
              style={{ flex: 1.4, font: '13px var(--ui)', padding: '8px 12px' }}
              placeholder="Endpoint: https://你的应用.app.workbuddy.host"
              spellCheck={false}
              autoCapitalize="off"
              value={cloudDraft.endpoint}
              onChange={(e) => setCloudDraft({ ...cloudDraft, endpoint: e.target.value })}
            />
            <input
              className="forge-input"
              aria-label="Publishable Key"
              style={{ flex: 1, font: '13px var(--ui)', padding: '8px 12px' }}
              placeholder="Publishable Key: wbpk_..."
              spellCheck={false}
              autoCapitalize="off"
              value={cloudDraft.publishableKey}
              onChange={(e) => setCloudDraft({ ...cloudDraft, publishableKey: e.target.value })}
            />
          </div>
          <div className="set-row" style={{ width: '100%' }}>
            <input
              className="forge-input"
              aria-label="OAuth Relay"
              style={{ font: '13px var(--ui)', padding: '8px 12px', width: '100%' }}
              placeholder="OAuth Relay（可选）: https://www.workbuddy.cn/v2/as/genie-baas/oauth"
              spellCheck={false}
              autoCapitalize="off"
              value={cloudDraft.oauthRelayBaseUrl}
              onChange={(e) => setCloudDraft({ ...cloudDraft, oauthRelayBaseUrl: e.target.value })}
            />
          </div>
          <div className="pr" style={{ marginTop: 0 }}>
            <button
              className="btn sm"
              onClick={() => {
                if (!cloudDraft.endpoint.trim() || !cloudDraft.publishableKey.trim()) {
                  setModelError('请填写 Endpoint 与 Publishable Key')
                  return
                }
                if (!writeCloudConfig(cloudDraft)) {
                  setModelError('配置保存失败，请检查浏览器存储权限')
                  return
                }
                resetCloudClient()
                setCloudCheck('')
                setModelLoading(true)
                setModelError('')
                void listCloudModels()
                  .then((items) => {
                    setModels(items)
                    say('云服务配置已保存')
                  })
                  .catch(() => setModelError('配置已保存，但模型列表加载失败，请检查配置是否正确'))
                  .finally(() => setModelLoading(false))
              }}
            >
              保存并加载模型
            </button>
            <button
              className="btn alt sm"
              onClick={() => {
                clearCloudConfig()
                resetCloudClient()
                setCloudDraft({ endpoint: '', oauthRelayBaseUrl: '', publishableKey: '' })
                setModels([])
                setCloudCheck('')
                setModelError('已清除云服务配置')
                say('已清除云服务配置')
              }}
            >
              清除配置
            </button>
          </div>
        </div>

        <div className="set-sec">
          <h4>AI 模型（免密钥）</h4>
          <div className="set-row" style={{ width: '100%' }}>
            <select
              aria-label="AI 模型"
              style={{ flex: 1 }}
              value={selectedModel}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            >
              {models.length
                ? models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || m.id}
                      {m.id === 'hy4flash-free' ? ' · 免费' : ''}
                    </option>
                  ))
                : <option value="">{modelLoading ? '正在加载模型…' : '暂无可用模型'}</option>}
            </select>
            <label className="small mut" style={{ fontWeight: 700 }}>
              每日上限{' '}
              <input type="number" min={5} max={500} value={ai.dailyLimit} style={{ width: 72 }} onChange={(e) => setAI({ dailyLimit: Math.max(5, Number(e.target.value) || 30) })} />
            </label>
          </div>
          {modelError && <div className="small warn-line">{modelError}</div>}
          {desktop && (
            <div className="set-row" style={{ width: '100%', alignItems: 'center', gap: 8 }}>
              <span className="small mut" style={{ fontWeight: 700 }}>
                桌面免密钥通道 {cloudCheck ? `· ${cloudCheck}` : '· 已启用'}
              </span>
              <button
                className="btn alt sm"
                disabled={cloudCheck === '检测中…' || !cloudDraft.endpoint || !cloudDraft.publishableKey}
                onClick={() => {
                  setCloudCheck('检测中…')
                  void testCloudConnection()
                    .then((n) => setCloudCheck(`正常（${n} 个模型）`))
                    .catch((e: unknown) => setCloudCheck(`异常：${e instanceof Error ? e.message : '连接失败'}`))
                }}
              >
                检测桌面通道
              </button>
            </div>
          )}
          <div className="small mut" style={{ fontWeight: 700 }}>
            使用你自己开通的 WorkBuddy 云服务模型，无需第三方 API Key；网页版访问域名需与配置中的应用发布域名一致，桌面版无此限制。
          </div>
          <div id="ai-usage">
            <div className="small mut" style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>今日</span>
              <span>{tally(day)}</span>
            </div>
            <div className="bar">
              <i style={{ width: `${Math.min(100, fill * 100)}%` }} />
            </div>
            <div className="small mut" style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 6, alignItems: 'center' }}>
              <span>累计（{usage.total.since} 起）</span>
              <span>
                {tally(usage.total)}{' '}
                <button className="link" onClick={resetUsageTotal}>
                  清零统计
                </button>
              </span>
            </div>
          </div>
          <div className="pr" style={{ marginTop: 0 }}>
            <button
              className={dirty ? 'btn sm' : 'btn alt sm'}
              onClick={() => {
                void saveDraft().then((ok) => {
                  if (ok) say('已保存')
                })
              }}
            >
              保存模型
            </button>
          </div>
        </div>
        <div className="set-sec">
          <h4>
            本地数据{' '}
            <em>
              <span className="save-dot" /> 自动保存
            </em>
          </h4>
          <div className="card" id="set-stats">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>
                <b>{ids.length - ph}</b> 核心词 · <b>{ph}</b> 挂靠短语 · <b>{ids.filter((k) => data.learn[k].stage === 5).length}</b> 运用
              </span>
              <span>
                <b>{allDocs(data).length}</b> 文章 · <b>{data.vaults.length}</b> 仓库
              </span>
            </div>
          </div>
          <div className="pr" style={{ marginTop: 4 }}>
            <button className="btn sm" onClick={doExport}>
              导出备份 (.json)
            </button>
            <button className="btn alt sm" onClick={() => file.current?.click()}>
              恢复备份
            </button>
            {desktop && (
              <button className="btn alt sm" onClick={() => {
                void desktop?.openBackupsFolder().catch(() => false).then((ok) => {
                  if (!ok) say('无法打开自动备份目录')
                })
              }}>
                自动备份目录
              </button>
            )}
            {IS_TEST && demoOn(data) && (
              <button
                className="btn alt sm"
                style={{ marginLeft: 'auto' }}
                onClick={() => {
                  onClose()
                  useApp.setState({ demoAsk: 'settings' })
                }}
              >
                清除演示内容
              </button>
            )}
            {IS_TEST && (
              <button
                className="btn alt sm"
                style={demoOn(data) ? undefined : { marginLeft: 'auto' }}
                onClick={() => {
                  resetDemo()
                  say('已恢复演示数据')
                }}
              >
                重置演示
              </button>
            )}
            <button
              className="btn sm danger-btn"
              style={IS_TEST ? undefined : { marginLeft: 'auto' }}
              onClick={async () => {
                if (!window.confirm('清空文章、拼块、学习记录和 AI 缓存？现有备份仍可用于恢复。')) return
                onClose()
                const restore = await clearAll()
                if (!restore) return
                useReader.getState().set({ cur: null, sel: null, po: false, ctx: false, ann: null })
                say('已清空学习数据', () => {
                  void restore().then((ok) => {
                    if (ok) say('已撤销清空')
                  })
                })
              }}
            >
              清空数据
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                doImport(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
        </div>

        <div className="small mut" style={{ textAlign: 'center', fontWeight: 700, paddingTop: 4 }}>
          Luzzle v1.0.0{desktop ? ' · 桌面版' : ''}{IS_TEST ? ' · 测试版' : ''}
          <div className="data-src">词典 ECDICT（MIT）· 词素 MorphoLex-EN（Sánchez-Gutiérrez et al., 2018）、MorphyNet（CC BY-SA 3.0，源自 Wiktionary）· 例句 Tatoeba（CC BY 2.0 FR）</div>
        </div>
      </div>
    </div>
  )
}
