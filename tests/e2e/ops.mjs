// Health checks, error tracking and feature flags (emulators + running app, see run.mjs).
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
const { chromium } = createRequire(import.meta.url)('playwright')

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Emulator env not set.'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()

let passed = 0, failed = 0
async function step(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`) }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 3).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }
const until = async (fn, label, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 300)) } throw new Error(`timed out: ${label}`) }

await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
{ // Reset flags left by an earlier run; the app re-reads them within 30 s.
  const ref = db.collection('platform_settings').doc('feature_flags')
  if ((await ref.get()).exists) { await ref.delete(); await new Promise(r => setTimeout(r, 31000)) }
}
const run = Date.now().toString(36); const PW = 'Passw0rd!ops1'; const now = new Date().toISOString()
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
const G = `GYM-OPS-${run.slice(-4).toUpperCase()}`
const owner = await user(`oo.${run}@example.com`, 'Ops Owner', { role: 'owner', gymCode: G })
await db.collection('gyms').doc(G).set({ gymCode: G, gymName: `Ops Gym ${run}`, ownerUid: owner.uid, status: 'Active', createdAt: now })
await db.collection('gym_settings').doc(G).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR' })
await db.collection('gym_subscriptions').doc(G).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString() })
await db.collection('users').doc(owner.uid).set({ uid: owner.uid, role: 'owner', gymCode: G })
const mem = db.collection('members').doc()
await mem.set({ gymId: G, name: 'Dues Person', email: `dp.${run}@example.com`, phone: '9811200201', plan: 'Gold', status: 'Active', startDate: '2026-01-01', expiryDate: '2027-12-01', paymentFee: 3000, paymentAmount: 1000, outstandingAmount: 2000, created_at: now })
const tx = await db.collection('member_transactions').add({ gymId: G, memberId: mem.id, memberName: 'Dues Person', amount: 1000, method: 'Cash', status: 'PAID', created_at: now, resolved_at: now })
const admin = await user(`oa.${run}@example.com`, 'Ops Admin', { role: 'super_admin' })

const browser = await chromium.launch()
async function session(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000)
  await page.goto(`${BASE}/login`); await page.getByRole('button', { name: /Full command center/ }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click(); await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
  return { ctx, page }
}

await step('Health: public check answers ok without details; the secret unlocks details', async () => {
  const r = await fetch(`${BASE}/api/health`); const j = await r.json()
  assert(r.status === 200 && j.status === 'ok' && j.checks.database === 'ok' && !j.details, JSON.stringify(j))
  assert(r.headers.get('cache-control')?.includes('no-store'), 'cacheable')
  const d = await (await fetch(`${BASE}/api/health`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).json()
  assert(d.details?.database?.ok && d.details.dailyJob && d.details.errors, JSON.stringify(d))
  const bad = await (await fetch(`${BASE}/api/health`, { headers: { authorization: 'Bearer wrong' } })).json()
  assert(!bad.details, 'wrong secret got details')
  assert((await fetch(`${BASE}/api/health`, { method: 'HEAD' })).status === 200, 'HEAD')
})

await step('Health: a run of the daily job is recorded and shows as healthy', async () => {
  const r = await fetch(`${BASE}/api/cron/subscriptions`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
  assert(r.status === 200, `cron ${r.status}`)
  const d = await (await fetch(`${BASE}/api/health`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).json()
  assert(d.details.dailyJob.ok === true && d.details.dailyJob.lastRunAt, JSON.stringify(d.details.dailyJob))
})

const marker = `OpsTest${run}`
await step('Errors: a reported error is stored once, grouped, and scrubbed of personal data', async () => {
  const send = () => fetch(`${BASE}/api/errors`, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify({ message: `${marker} failed for rahul@example.com 9876543210`, stack: 'Error\n    at x (app/members/members-client.js:10:5)', path: '/members' }) })
  assert((await send()).status === 204, 'first report')
  assert((await send()).status === 204, 'second report')
  const g = await until(async () => { const s = await db.collection('error_groups').get(); return s.docs.map(d => d.data()).find(d => d.message.includes(marker) && d.count >= 2) }, 'group with count 2')
  assert(!g.message.includes('rahul@example.com') && !g.message.includes('9876543210'), `not scrubbed: ${g.message}`)
  const x = await fetch(`${BASE}/api/errors`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ message: 'x' }) })
  assert(x.status === 403, `cross-site report allowed: ${x.status}`)
})

await step('Errors: a real crash in the browser is reported automatically', async () => {
  const o = await session(owner.email)
  await o.page.goto(`${BASE}/dashboard`)
  await o.page.evaluate((m) => { setTimeout(() => { throw new Error(`${m} browser crash`) }, 0) }, marker)
  const g = await until(async () => { const s = await db.collection('error_groups').get(); return s.docs.map(d => d.data()).find(d => d.message.includes(`${marker} browser crash`)) }, 'browser error stored')
  assert(g.source === 'client' && (g.roles || []).includes('owner') && (g.gyms || []).includes(G), JSON.stringify({ s: g.source, r: g.roles, g: g.gyms }))
  await o.ctx.close()
})

await step('Errors and flags pages are Super Admin only', async () => {
  const o = await session(owner.email)
  for (const p of ['/super-admin/errors', '/super-admin/flags']) { await o.page.goto(`${BASE}${p}`); assert(!new URL(o.page.url()).pathname.startsWith('/super-admin'), `owner reached ${p}`) }
  await o.ctx.close()
})

const a = await session(admin.email)
await step('Errors: Super Admin sees the error and can mark it fixed', async () => {
  await a.page.goto(`${BASE}/super-admin/errors`); await a.page.waitForLoadState('networkidle')
  const item = a.page.locator('[data-testid="error-list"] li', { hasText: `${marker} failed` }).locator('visible=true').first(); await item.waitFor()
  assert((await item.innerText()).includes('2×'), 'count shown')
  await item.locator('button').first().click(); await item.getByTestId('error-toggle').click()
  await a.page.getByText('Marked as fixed').waitFor()
  await a.page.goto(`${BASE}/super-admin/errors?status=resolved`)
  await a.page.locator('[data-testid="error-list"] li', { hasText: `${marker} failed` }).locator('visible=true').first().waitFor()
  await a.page.goto(`${BASE}/super-admin/health`)
  await a.page.getByTestId('live-checks').locator('visible=true').first().getByText('Database').waitFor()
})

async function setFlag(key, mode, gyms) {
  await a.page.goto(`${BASE}/super-admin/flags`)
  await a.page.waitForLoadState('networkidle')
  const card = a.page.getByTestId(`flag-${key}`).locator('visible=true').first(); await card.waitFor()
  await card.getByRole('radio', { name: mode === 'on' ? 'On' : mode === 'off' ? 'Off' : 'Some gyms' }).click()
  if (gyms !== undefined) await card.getByTestId(`flag-gyms-${key}`).fill(gyms)
  await card.getByTestId(`flag-save-${key}`).click()
}
const o = await session(owner.email)
const receiptLinks = async () => { await o.page.goto(`${BASE}/dashboard/payments`); await o.page.getByText('Dues Person').first().waitFor(); return o.page.locator('[data-testid="receipt-link"]').locator('visible=true').count() }
const waButtons = async () => { await o.page.goto(`${BASE}/members`); await o.page.getByText('Dues Person').first().waitFor(); await o.page.waitForTimeout(800); return o.page.locator('[data-testid="wa-reminder"]').locator('visible=true').count() }

await step('Flags: features are on by default', async () => {
  assert(await receiptLinks() === 1, 'receipt link'); assert(await waButtons() === 1, 'whatsapp button')
})
await step('Flags: turning receipts off hides the buttons and the receipt page refuses', async () => {
  await setFlag('receipts', 'off'); await a.page.getByText(/Payment receipts: off/).waitFor()
  assert(await receiptLinks() === 0, 'receipt link still shown')
  await o.page.goto(`${BASE}/receipt/${tx.id}`); await o.page.getByRole('heading', { name: 'Receipts are turned off' }).waitFor()
  assert(await waButtons() === 1, 'whatsapp should be unaffected')
})
await step('Flags: "some gyms" turns a feature on only for the listed gyms; bad codes are refused', async () => {
  await setFlag('receipts', 'some', 'GYM-DOES-NOT-EXIST'); await a.page.getByText(/Unknown gym code/).waitFor()
  await setFlag('receipts', 'some', G.toLowerCase()); await a.page.getByText(/only selected gyms/).waitFor()
  assert(await receiptLinks() === 1, 'listed gym should have receipts')
  await setFlag('receipts', 'some', 'GYM-' + 'X'.repeat(3)); // unknown → refused, setting unchanged
  await setFlag('whatsapp_reminders', 'off'); await a.page.getByText(/WhatsApp reminders: off/).waitFor()
  assert(await waButtons() === 0, 'whatsapp button still shown')
  const audit = await db.collection('audit_logs').where('action', '==', 'FEATURE_FLAG_CHANGED').get()
  assert(audit.size >= 3, `audit entries ${audit.size}`)
})
await step('Flags: back on for everyone', async () => {
  await setFlag('receipts', 'on'); await a.page.getByText(/Payment receipts: on/).waitFor()
  await setFlag('whatsapp_reminders', 'on'); await a.page.getByText(/WhatsApp reminders: on/).waitFor()
  assert(await receiptLinks() === 1 && await waButtons() === 1, 'not restored')
})

await browser.close()
console.log(`\n${passed} passed${failed ? ` — ${failed} FAILED` : ''}`)
process.exit(failed ? 1 : 0)
