import test from 'node:test'
import assert from 'node:assert/strict'
import { assertTrustedRequest } from '../server/recordSafety.mjs'

const request = (method, headers = {}) => ({ method, headers: { host: '127.0.0.1:5184', ...headers } })

test('trusted Vite request may write JSON', () => {
  assert.doesNotThrow(() => assertTrustedRequest(request('POST', {
    origin: 'http://127.0.0.1:5183',
    'content-type': 'application/json',
    'x-showcase-client': '1',
  })))
})

test('host rebinding and foreign browser origins are rejected', () => {
  assert.throws(() => assertTrustedRequest(request('GET', { host: 'malicious.example:5184' })), { statusCode: 403 })
  assert.throws(() => assertTrustedRequest(request('POST', {
    origin: 'https://malicious.example',
    'content-type': 'application/json',
    'x-showcase-client': '1',
  })), { statusCode: 403 })
})

test('form posts and writes without the custom header are rejected', () => {
  assert.throws(() => assertTrustedRequest(request('POST', { 'content-type': 'application/x-www-form-urlencoded' })), { statusCode: 403 })
  assert.throws(() => assertTrustedRequest(request('DELETE', { 'content-type': 'application/json' })), { statusCode: 403 })
})
