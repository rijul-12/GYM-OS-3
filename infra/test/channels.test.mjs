// Runs the AppSync Events channel handlers with a stand-in for @aws-appsync/utils.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

class Unauthorized extends Error {}
globalThis.__util = { unauthorized() { throw new Unauthorized('Unauthorized') } }
const load = async f => import('data:text/javascript,' + encodeURIComponent(
  fs.readFileSync(new URL(`../appsync/${f}`, import.meta.url), 'utf8').replace(/import \{ util \} from '@aws-appsync\/utils'/, 'const util = globalThis.__util')))
const gym = await load('gym-channel.js')
const user = await load('user-channel.js')
const ctx = (path, claims, sub = 'sub-1') => ({ info: { channel: { path } }, identity: { sub, claims } })
const allowed = (h, c) => { try { h.onSubscribe(c); return true } catch (e) { if (e instanceof Unauthorized) return false; throw e } }

test('members and owners can follow their own gym’s live counts, not another gym’s', () => {
  assert.equal(allowed(gym, ctx('/gym/GYM-A/live', { 'custom:gym_id': 'GYM-A', 'custom:role': 'member' })), true)
  assert.equal(allowed(gym, ctx('/gym/GYM-B/live', { 'custom:gym_id': 'GYM-A', 'custom:role': 'owner' })), false)
  assert.equal(allowed(gym, ctx('/gym/GYM-A/live', {})), false)
})

test('only the owner hears who checked in', () => {
  assert.equal(allowed(gym, ctx('/gym/GYM-A/owner', { 'custom:gym_id': 'GYM-A', 'custom:role': 'owner' })), true)
  assert.equal(allowed(gym, ctx('/gym/GYM-A/owner', { 'custom:gym_id': 'GYM-A', 'custom:role': 'trainer' })), false)
  assert.equal(allowed(gym, ctx('/gym/GYM-A/owner', { 'custom:gym_id': 'GYM-A', 'custom:role': 'member' })), false)
})

test('wildcards and unknown topics are refused', () => {
  assert.equal(allowed(gym, ctx('/gym/GYM-A/*', { 'custom:gym_id': 'GYM-A', 'custom:role': 'owner' })), false)
  assert.equal(allowed(gym, ctx('/gym/GYM-A/live/extra', { 'custom:gym_id': 'GYM-A', 'custom:role': 'owner' })), false)
  assert.equal(allowed(gym, ctx('/gym/GYM-A/payments', { 'custom:gym_id': 'GYM-A', 'custom:role': 'owner' })), false)
})

test('a user can listen only to their own notifications', () => {
  assert.equal(allowed(user, ctx('/user/sub-1/notifications', {})), true)
  assert.equal(allowed(user, ctx('/user/sub-2/notifications', {})), false)
})
