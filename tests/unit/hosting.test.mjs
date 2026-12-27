import { test } from 'node:test'
import assert from 'node:assert/strict'

import { pickClientIp } from '../../lib/server/client-ip.js'

const headers = (h) => (name) => h[name] ?? null

// ---------------------------------------------------------------- client IP
test('client IP prefers the address CloudFront writes itself', () => {
  // On CloudFront a browser can send its own x-forwarded-for; CloudFront appends to it.
  const r = pickClientIp(headers({ 'cloudfront-viewer-address': '203.0.113.9:51234', 'x-forwarded-for': '1.1.1.1, 203.0.113.9' }))
  assert.deepEqual(r, { ip: '203.0.113.9', source: 'cloudfront-viewer-address' })
})

test('client IP handles IPv6 viewer addresses', () => {
  assert.equal(pickClientIp(headers({ 'cloudfront-viewer-address': '2001:db8:85a3::8a2e:370:7334:443' })).ip, '2001:db8:85a3::8a2e:370:7334')
})

test('client IP falls back to x-forwarded-for, then x-real-ip', () => {
  assert.deepEqual(pickClientIp(headers({ 'x-forwarded-for': ' 198.51.100.7 , 10.0.0.1' })), { ip: '198.51.100.7', source: 'x-forwarded-for (first entry)' })
  assert.deepEqual(pickClientIp(headers({ 'x-real-ip': '198.51.100.8' })), { ip: '198.51.100.8', source: 'x-real-ip' })
  assert.deepEqual(pickClientIp(headers({})), { ip: 'unknown', source: 'none' })
})
