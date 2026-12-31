import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

// Every exported Server Action runs with Admin privileges, so each one must check
// the caller. This test fails if an exported action contains none of the guards
// below, unless it is listed as intentionally public with a reason.
const GUARDS = /\b(authorize|getSession|requireRole|ownerContext|trainerContext|getMemberForSession|getTrainerForSession)\s*\(/
const PUBLIC = {
  'actions/auth.js:createSessionAction': 'verifies a Firebase ID token itself',
  'actions/auth.js:resetPasswordAction': 'public by design; rate limited, uniform response',
  'actions/auth.js:logoutAction': 'only clears the caller\'s own cookies',
  'actions/db/registration.js:processOwnerRegistration': 'sign-up; rate limited',
  'actions/db/registration.js:processTrainerRegistration': 'sign-up; invite token or gym code; rate limited',
  'actions/db/registration.js:processMemberRegistration': 'sign-up; gym code; rate limited',
  'actions/db/registration.js:getTrainerInvite': 'looks up a 256-bit single-use token; rate limited',
  'actions/db/public.js:getLandingStats': 'aggregate counts only',
  'actions/db/public.js:getPublicGyms': 'names of gyms that opted in',
  'actions/website-public.js:submitEnquiry': 'form on a published gym website; gym from the verified slug, never the browser; rate limited per IP, gym and phone; bot checks',
}

// All top-level functions in a file (exported or not) with their bodies, parsed with
// bracket matching so default parameters such as `(input = {})` are handled.
function functions(src) {
  const out = []
  const re = /(export\s+)?(?:async\s+)?function\s+(\w+)\s*\(/g
  let m
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1
    for (; i < src.length && depth; i++) { if (src[i] === '(') depth++; else if (src[i] === ')') depth--; }
    const start = src.indexOf('{', i)
    let j = start, d = 0
    for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break }
    out.push({ name: m[2], exported: !!m[1], params: src.slice(m.index + m[0].length, i - 1), body: src.slice(start, j + 1) })
  }
  return out
}

// A function is guarded if it calls a guard itself or calls another function in the
// same file that is guarded (e.g. setStatus → ownerContext).
function guarded(fn, all, seen = new Set()) {
  if (GUARDS.test(fn.body)) return true
  if (seen.has(fn.name)) return false
  seen.add(fn.name)
  return all.some(other => other !== fn && new RegExp(`\\b${other.name}\\s*\\(`).test(fn.body) && guarded(other, all, seen))
}

// `role` here is only the tab the user picked on the login screen; the real role comes from the verified token.
const ROLE_TAB_ONLY = new Set(['actions/auth.js:createSessionAction'])
// The scanned QR code is data to validate, and is checked against the member's own gym from the session.
const QR_CODE_INPUT = new Set(['actions/db/attendance.js:getAttendancePreCheck', 'actions/db/attendance.js:markQrAttendance'])

const files = ['actions', 'actions/db'].flatMap(d => fs.readdirSync(d).filter(f => f.endsWith('.js')).map(f => path.join(d, f)))

test('every exported Server Action authorises its caller', () => {
  const unguarded = []
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8')
    if (!src.startsWith("'use server'")) continue
    const all = functions(src)
    for (const fn of all.filter(f => f.exported)) {
      const key = `${file}:${fn.name}`
      if (PUBLIC[key]) continue
      if (!guarded(fn, all)) unguarded.push(key)
    }
  }
  assert.deepEqual(unguarded, [], `Server Actions without an authorisation check:\n${unguarded.join('\n')}`)
})

test('no Server Action takes a gym id, uid or role from its arguments to decide access', () => {
  const suspicious = []
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8')
    if (!src.startsWith("'use server'")) continue
    for (const fn of functions(src).filter(f => f.exported)) {
      if (ROLE_TAB_ONLY.has(`${file}:${fn.name}`) || QR_CODE_INPUT.has(`${file}:${fn.name}`)) continue
      // A Super Admin acts on a gym or user chosen by id; that is only acceptable when the action is Super Admin only.
      if (/authorize\('super_admin'\)/.test(fn.body)) continue
      if (/\b(gymId|gymCode|uid|role|userId)\b/.test(fn.params) && !/_unused|gymIdParam/.test(fn.params)) suspicious.push(`${file}:${fn.name}(${fn.params})`)
    }
  }
  assert.deepEqual(suspicious, [], `Actions taking identity parameters:\n${suspicious.join('\n')}`)
})
