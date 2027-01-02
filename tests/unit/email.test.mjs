import { test } from 'node:test'
import assert from 'node:assert/strict'

// lib/email.js imports url-builder relatively; it has no other side effects at import time.
const load = async () => import(`../../lib/email.js?${Math.random()}`)

test('sender falls back to a valid address when the SMTP login is not an e-mail', async () => {
  const saved = { ...process.env }
  try {
    delete process.env.EMAIL_FROM
    process.env.SMTP_USER = 'apikey'
    assert.equal((await load()).fromAddress(), 'BGM <no-reply@bestgymmanager.in>')
    process.env.SMTP_USER = 'billing@gymos.app'
    assert.equal((await load()).fromAddress(), 'BGM <billing@gymos.app>')
    process.env.EMAIL_FROM = 'BGM <hello@gymos.app>'
    assert.equal((await load()).fromAddress(), 'BGM <hello@gymos.app>')
    assert.equal((await load()).getEmailWarnings().length, 0)
  } finally { process.env = saved }
})

test('HTML escaping neutralises markup in user-supplied values', async () => {
  const { escapeHtml } = await load()
  assert.equal(escapeHtml('<img src=x onerror="a()">&\''), '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;')
})
