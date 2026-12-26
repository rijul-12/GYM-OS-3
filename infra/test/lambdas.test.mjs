import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as migrate from '../lambda/cognito-migrate/index.mjs'
import * as daily from '../lambda/daily-job/index.mjs'

const users = { 'fb-uid-1': { id: 'fb-uid-1', email: 'owner@example.com', role: 'owner', gym_id: 'GYM-A', name: 'Asha', status: 'active' },
                'fb-uid-2': { id: 'fb-uid-2', email: 'gone@example.com', role: 'member', gym_id: 'GYM-A', name: null, status: 'disabled' } }
migrate.deps.firebaseSignIn = async (email, password) => {
  const u = Object.values(users).find(x => x.email === email)
  return u && password === 'right-password' ? { uid: u.id } : { error: 'INVALID_LOGIN_CREDENTIALS' }
}
migrate.deps.findUser = async (by, v) => by === 'id' ? users[v] || null : Object.values(users).find(u => u.email === v.toLowerCase()) || null
const ev = (triggerSource, userName, password) => ({ triggerSource, userName, request: { password }, response: {} })
const logs = []; const realLog = console.log; console.log = (...a) => logs.push(a.join(' '))

test('the right Firebase password migrates the user with role and gym from the database', async () => {
  const r = await migrate.handler(ev('UserMigration_Authentication', 'owner@example.com', 'right-password'))
  assert.equal(r.response.finalUserStatus, 'CONFIRMED')
  assert.equal(r.response.messageAction, 'SUPPRESS')
  assert.deepEqual(r.response.userAttributes, { email: 'owner@example.com', email_verified: 'true', 'custom:legacy_uid': 'fb-uid-1', 'custom:role': 'owner', 'custom:gym_id': 'GYM-A', name: 'Asha' })
})

test('a wrong password, an unknown e-mail and a disabled account all get the same error', async () => {
  for (const [u, p] of [['owner@example.com', 'wrong'], ['nobody@example.com', 'right-password'], ['gone@example.com', 'right-password']]) {
    await assert.rejects(migrate.handler(ev('UserMigration_Authentication', u, p)), { message: 'Incorrect username or password.' })
  }
})

test('forgot password creates the Cognito user so the reset code can be sent', async () => {
  const r = await migrate.handler(ev('UserMigration_ForgotPassword', 'OWNER@example.com'))
  assert.equal(r.response.userAttributes['custom:legacy_uid'], 'fb-uid-1')
  assert.equal(r.response.finalUserStatus, undefined)
  await assert.rejects(migrate.handler(ev('UserMigration_ForgotPassword', 'nobody@example.com')))
})

test('logs never contain e-mail addresses or passwords', () => {
  const all = logs.join('\n')
  assert.ok(!/@example\.com/.test(all), all)
  assert.ok(!/right-password|wrong/.test(all), all)
  console.log = realLog
})

test('the daily job sends the secret and fails unless the app answers 200', async () => {
  process.env.JOB_URL = 'https://staging.example/api/cron/subscriptions'
  daily.deps.secret = async () => 's3cret'
  let seen
  daily.deps.fetch = async (url, init) => { seen = { url, auth: init.headers.authorization }; return { status: 200, text: async () => '{"ok":true}' } }
  const quiet = console.log; console.log = () => {}
  assert.deepEqual(await daily.handler(), { status: 200 })
  assert.deepEqual(seen, { url: process.env.JOB_URL, auth: 'Bearer s3cret' })
  daily.deps.fetch = async () => ({ status: 401, text: async () => 'no' })
  await assert.rejects(daily.handler(), /401/)
  console.log = quiet
})
