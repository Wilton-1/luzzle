import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCloudConfig, isCloudConfigured, readCloudConfig, writeCloudConfig } from './cloudConfig'

class MemoryStorage {
  private map = new Map<string, string>()
  clear() { this.map.clear() }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string) { this.map.set(k, String(v)) }
  removeItem(k: string) { this.map.delete(k) }
}

describe('cloud config (per-user, local only)', () => {
  beforeEach(() => {
    const store = new MemoryStorage()
    vi.stubGlobal('localStorage', store)
  })

  it('ships empty by default', () => {
    expect(readCloudConfig()).toEqual({ endpoint: '', oauthRelayBaseUrl: '', publishableKey: '' })
    expect(isCloudConfigured()).toBe(false)
  })

  it('saves and reads the user-supplied config locally', () => {
    const ok = writeCloudConfig({
      endpoint: 'https://my-app.app.workbuddy.host/',
      oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth/',
      publishableKey: 'wbpk_user',
    })
    expect(ok).toBe(true)
    expect(readCloudConfig()).toEqual({
      endpoint: 'https://my-app.app.workbuddy.host',
      oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
      publishableKey: 'wbpk_user',
    })
    expect(isCloudConfigured()).toBe(true)
  })

  it('does not treat a partial config as configured', () => {
    writeCloudConfig({ endpoint: 'https://my-app.app.workbuddy.host', oauthRelayBaseUrl: '', publishableKey: '' })
    expect(isCloudConfigured()).toBe(false)
  })

  it('clears the local config', () => {
    writeCloudConfig({ endpoint: 'https://my-app.app.workbuddy.host', oauthRelayBaseUrl: '', publishableKey: 'wbpk_user' })
    clearCloudConfig()
    expect(isCloudConfigured()).toBe(false)
    expect(localStorage.getItem('luzzle.cloud.config.v1')).toBeNull()
  })

  it('ignores malformed stored data', () => {
    localStorage.setItem('luzzle.cloud.config.v1', '{not json')
    expect(readCloudConfig()).toEqual({ endpoint: '', oauthRelayBaseUrl: '', publishableKey: '' })
  })
})
