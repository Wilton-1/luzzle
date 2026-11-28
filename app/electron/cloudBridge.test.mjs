import assert from 'node:assert/strict'
import test from 'node:test'
import { isCloudRequest, normalizeOrigin, rewriteRequestHeaders, rewriteResponseHeaders } from './cloudBridge.mjs'

const endpoint = 'https://luzzle-word-puzzle.app.workbuddy.host'
const cloudOrigin = normalizeOrigin(endpoint)

test('normalizeOrigin only accepts absolute http(s) URLs', () => {
  assert.equal(normalizeOrigin(`${endpoint}/?sharecode=X`), endpoint)
  assert.equal(normalizeOrigin('app://luzzle'), '')
  assert.equal(normalizeOrigin('/relative'), '')
  assert.equal(normalizeOrigin(''), '')
})

test('isCloudRequest matches only the app cloud data plane', () => {
  assert.equal(isCloudRequest(`${endpoint}/.cloud/llm/chat/completions`, cloudOrigin), true)
  assert.equal(isCloudRequest(`${endpoint}/index.html`, cloudOrigin), false)
  assert.equal(isCloudRequest('https://other.example/.cloud/llm/models', cloudOrigin), false)
  assert.equal(isCloudRequest(`${endpoint}/.cloud/llm/models`, ''), false)
})

test('rewriteRequestHeaders presents the published origin upstream', () => {
  const out = rewriteRequestHeaders({ origin: 'app://luzzle', 'x-wb-webapp-access-key': 'wbpk_test' }, cloudOrigin)
  assert.equal(out.origin, undefined)
  assert.equal(out.Origin, cloudOrigin)
  assert.equal(out['x-wb-webapp-access-key'], 'wbpk_test')
})

test('rewriteResponseHeaders restores the renderer origin for Chromium CORS', () => {
  const out = rewriteResponseHeaders(
    { 'access-control-allow-origin': [cloudOrigin], 'content-type': ['text/event-stream'] },
    'app://luzzle',
  )
  assert.equal(out['access-control-allow-origin'], undefined)
  assert.deepEqual(out['Access-Control-Allow-Origin'], ['app://luzzle'])
  assert.deepEqual(out['content-type'], ['text/event-stream'])
})
