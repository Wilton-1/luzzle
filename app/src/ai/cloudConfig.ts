// WorkBuddy cloud config is supplied by each person who runs the app.
// No app-specific endpoint or publishable key is shipped in this repository:
// a downloader must activate their own WorkBuddy cloud app and paste the
// publicConfig it returns into Settings. The values are kept in local storage
// only (never committed, never sent anywhere except the configured endpoint).
const KEY = 'luzzle.cloud.config.v1'

export interface CloudConfig {
  endpoint: string
  oauthRelayBaseUrl: string
  publishableKey: string
}

export const emptyCloudConfig = (): CloudConfig => ({ endpoint: '', oauthRelayBaseUrl: '', publishableKey: '' })

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const readCloudConfig = (): CloudConfig => {
  const s = storage()
  if (!s) return emptyCloudConfig()
  try {
    const raw = s.getItem(KEY)
    if (!raw) return emptyCloudConfig()
    const v = JSON.parse(raw) as Partial<CloudConfig>
    return {
      endpoint: typeof v.endpoint === 'string' ? v.endpoint.trim().replace(/\/+$/, '') : '',
      oauthRelayBaseUrl: typeof v.oauthRelayBaseUrl === 'string' ? v.oauthRelayBaseUrl.trim().replace(/\/+$/, '') : '',
      publishableKey: typeof v.publishableKey === 'string' ? v.publishableKey.trim() : '',
    }
  } catch {
    return emptyCloudConfig()
  }
}

export const writeCloudConfig = (v: CloudConfig): boolean => {
  const s = storage()
  if (!s) return false
  const clean = {
    endpoint: v.endpoint.trim().replace(/\/+$/, ''),
    oauthRelayBaseUrl: v.oauthRelayBaseUrl.trim().replace(/\/+$/, ''),
    publishableKey: v.publishableKey.trim(),
  }
  try {
    s.setItem(KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}

export const clearCloudConfig = (): void => {
  try {
    storage()?.removeItem(KEY)
  } catch {}
}

export const isCloudConfigured = (): boolean => {
  const c = readCloudConfig()
  return !!c.endpoint && !!c.publishableKey
}
