// The write freeze used during data migration and rollback.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server.js'
import { register } from 'node:module'

// middleware.js imports 'next/server' the way Next's bundler allows; plain Node needs the extension.
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "next/server" ? "next/server.js" : s, c) }'), import.meta.url)
const { middleware, config } = await import('../../middleware.js')

const req = (path, method = 'GET') => new NextRequest(new URL(path, 'https://gymos.app'), { method })

test('with MAINTENANCE_MODE=on every page, server action and API answers 503', async () => {
  process.env.MAINTENANCE_MODE = 'on'
  try {
    for (const [path, method] of [['/', 'GET'], ['/portal', 'POST'], ['/dashboard', 'GET'], ['/api/webhooks/razorpay', 'POST'], ['/api/attendance/push', 'POST'], ['/api/cron/subscriptions', 'GET']]) {
      const res = middleware(req(path, method))
      assert.equal(res.status, 503, `${method} ${path}`)
      assert.equal(res.headers.get('retry-after'), '600')
    }
    assert.match(await middleware(req('/portal')).text(), /BGM is being upgraded/)
    assert.equal((await middleware(req('/api/webhooks/razorpay', 'POST')).json()).error.startsWith('BGM is being upgraded'), true)
  } finally { delete process.env.MAINTENANCE_MODE }
})

test('without it, API routes pass through untouched and pages keep their redirects', () => {
  assert.equal(middleware(req('/api/webhooks/razorpay', 'POST')).headers.get('x-middleware-next'), '1')
  const r = middleware(req('/dashboard'))
  assert.equal(r.status, 307)
  assert.match(r.headers.get('location'), /\/login\?next=%2Fdashboard/)
})

test('the middleware now also runs for /api, but never for static files', () => {
  const re = new RegExp('^' + config.matcher[0].replace('/(', '/(') + '$')
  assert.ok(re.test('/api/webhooks/razorpay'))
  for (const p of ['/_next/static/chunks/a.js', '/favicon.ico', '/images/logo.png']) assert.ok(!re.test(p), p)
})
