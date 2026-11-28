// Desktop transport bridge for WorkBuddy keyless models.
// The SDK still owns the model request; this module only adapts Origin/CORS
// headers so the desktop renderer is treated like the app's published domain.

export function normalizeOrigin(raw) {
  try {
    const u = new URL(String(raw ?? ''))
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.origin
  } catch {
    return ''
  }
}

export function isCloudRequest(url, cloudOrigin) {
  if (!cloudOrigin) return false
  try {
    const u = new URL(String(url))
    return u.origin === cloudOrigin && u.pathname.startsWith('/.cloud/')
  } catch {
    return false
  }
}

export function rewriteRequestHeaders(headers, cloudOrigin) {
  const out = {}
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() !== 'origin') out[key] = value
  }
  out.Origin = cloudOrigin
  return out
}

export function rewriteResponseHeaders(headers, rendererOrigin) {
  const out = {}
  for (const [key, value] of Object.entries(headers || {})) {
    if (key.toLowerCase() !== 'access-control-allow-origin') out[key] = value
  }
  // Chromium checks ACAO against the renderer's own origin (app://luzzle or
  // the dev-server origin), not against the Origin we send upstream.
  out['Access-Control-Allow-Origin'] = [rendererOrigin || 'null']
  return out
}
