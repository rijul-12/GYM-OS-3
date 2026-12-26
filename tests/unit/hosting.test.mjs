import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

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

// ---------------------------------------------------------------- Amplify env file
const script = path.resolve('scripts/amplify-write-env.mjs')
const REQUIRED = {
  NEXT_PUBLIC_FIREBASE_API_KEY: 'AIzaTest', NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo', NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:2:web:3', FIREBASE_PROJECT_ID: 'demo',
  FIREBASE_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nMIIEv+/=\nAbC\n-----END PRIVATE KEY-----\n',
}
function run(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bgm-env-'))
  const target = path.join(dir, '.env.production')
  const res = spawnSync(process.execPath, [script, target], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' })
  const file = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null
  fs.rmSync(dir, { recursive: true, force: true })
  return { ...res, file }
}

test('Amplify env file round-trips awkward values and never prints them', () => {
  const tricky = { SMTP_PASS: 'pa$$w0rd${HOME}"it\'s"#x', CRON_SECRET: 'a\\b\\\\c', EMAIL_FROM: 'BGM <a@b.com>' }
  const r = run({ ...REQUIRED, ...tricky, UNRELATED_SECRET: 'must-not-be-copied' })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(!r.file.includes('UNRELATED_SECRET'), 'only allowlisted variables are written')
  for (const v of [...Object.values(tricky), 'MIIEv+/=']) assert.ok(!r.stdout.includes(v) && !r.stderr.includes(v), 'values are not printed')
})

test('Amplify env file step fails the build when Firebase settings are missing', () => {
  const { FIREBASE_PRIVATE_KEY, ...rest } = REQUIRED
  const r = run(rest)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /Missing required environment variables: FIREBASE_PRIVATE_KEY/)
  assert.equal(r.file, null, 'no partial file is left behind')
})

test('Amplify env file step refuses secrets with NEXT_PUBLIC_ names', () => {
  const r = run({ ...REQUIRED, NEXT_PUBLIC_RAZORPAY_KEY_SECRET: 'x' })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /NEXT_PUBLIC_RAZORPAY_KEY_SECRET looks like a secret/)
})
