import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateFlag, normalizeFlag, evaluateAll } from '../../lib/feature-flags.js'
import { scrub, fingerprint, isNoise } from '../../lib/error-fingerprint.js'

test('flags: default on, off, and per-gym lists', () => {
  assert.equal(evaluateFlag('receipts', {}, 'GYM-1'), true)
  assert.equal(evaluateFlag('receipts', { receipts: { mode: 'off' } }, 'GYM-1'), false)
  const some = { receipts: { mode: 'some', gyms: ['gym-1', ' GYM-2 '] } }
  assert.equal(evaluateFlag('receipts', some, 'GYM-1'), true)
  assert.equal(evaluateFlag('receipts', some, 'gym-2'), true)
  assert.equal(evaluateFlag('receipts', some, 'GYM-3'), false)
  assert.equal(evaluateFlag('receipts', some, null), false)
  assert.equal(evaluateFlag('no_such_flag', {}, 'GYM-1'), false)
  assert.deepEqual(normalizeFlag('receipts', { mode: 'banana' }), { mode: 'on', gyms: [] })
  assert.deepEqual(Object.keys(evaluateAll({}, 'X')).sort(), ['bgm_progress', 'receipts', 'website_studio', 'whatsapp_reminders'])
})

test('errors: scrub removes e-mails, long numbers and ids', () => {
  const s = scrub('Failed for rahul@example.com phone 9876543210 doc aB3dE5fG7hJ9kL1mN3pQ5rS7tU')
  assert.ok(!s.includes('rahul@example.com') && !s.includes('9876543210') && !s.includes('aB3dE5fG7hJ9kL1mN3pQ5rS7tU'), s)
})

test('errors: the same bug groups together, different bugs do not', () => {
  const st = 'TypeError: x\n    at render (webpack-internal:///./app/members/members-client.js:120:15)'
  const a = fingerprint({ source: 'client', message: "Cannot read properties of undefined (reading 'name')", stack: st })
  const b = fingerprint({ source: 'client', message: "Cannot read properties of undefined (reading 'name')", stack: st.replace('120:15', '121:3') })
  const c = fingerprint({ source: 'client', message: 'Network down', stack: st })
  const d = fingerprint({ source: 'client', message: 'Item 42 failed', stack: '' })
  const e = fingerprint({ source: 'client', message: 'Item 77 failed', stack: '' })
  assert.equal(a, b); assert.notEqual(a, c); assert.equal(d, e)
  assert.equal(isNoise({ message: 'ResizeObserver loop limit exceeded' }), true)
  assert.equal(isNoise({ message: 'x', stack: 'at chrome-extension://abc/x.js' }), true)
  assert.equal(isNoise({ message: 'TypeError: x' }), false)
})

test('errors: group ids are always 20 lowercase hex characters', () => {
  for (let i = 0; i < 2000; i++) {
    const id = fingerprint({ source: i % 2 ? 'client' : 'server', message: `Message ${i} ${'x'.repeat(i % 37)} ${String.fromCharCode(65 + (i % 26))}`, stack: `at f${i} (app/p${i % 13}.js:1:1)` })
    assert.match(id, /^[a-f0-9]{20}$/, `bad id ${id}`)
  }
})
