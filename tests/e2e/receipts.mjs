// Payment receipts and WhatsApp reminders (emulators + running app, see run.mjs).
// Checks who may open which receipt, that unconfirmed payments get none, and
// that reminder links carry the right number and message.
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

await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const run = Date.now().toString(36); const PW = 'Passw0rd!rcpt'; const now = new Date().toISOString()
const ist = (n = 0) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
async function gym(id, name, email) {
  const o = await user(email, `${name} Owner`, { role: 'owner', gymCode: id })
  await db.collection('gyms').doc(id).set({ gymCode: id, gymName: name, name, ownerUid: o.uid, email, status: 'Active', createdAt: now })
  await db.collection('gym_settings').doc(id).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', address: '12 MG Road, Pune', phone: '+91 20 5555 0101', gstin: '27ABCDE1234F1Z5' })
  await db.collection('gym_subscriptions').doc(id).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
  await db.collection('users').doc(o.uid).set({ uid: o.uid, role: 'owner', gymCode: id })
  return o
}
const G = `GYM-RCP-${run.slice(-4).toUpperCase()}`, G2 = `GYM-RC2-${run.slice(-4).toUpperCase()}`
const owner = await gym(G, `Receipt Gym ${run}`, `ro.${run}@example.com`)
const owner2 = await gym(G2, `Other Gym ${run}`, `ro2.${run}@example.com`)
async function member(name, email, extra) {
  const u = await user(email, name, { role: 'member', gymCode: G })
  await db.collection('members').doc(u.uid).set({ gymId: G, authUid: u.uid, name, email, plan: 'Gold', status: 'Active', startDate: ist(-20), paymentFee: 3000, created_at: now, ...extra })
  return u
}
const a = await member('Asha Paid', `ra.${run}@example.com`, { phone: '9811200011', expiryDate: ist(40), paymentAmount: 3000, outstandingAmount: 0 })
const b = await member('Bina Dues', `rb.${run}@example.com`, { phone: '+91 98112 00012', expiryDate: ist(40), paymentAmount: 1000, outstandingAmount: 2000 })
await member('Chet Soon', `rc.${run}@example.com`, { phone: '09811200013', expiryDate: ist(3), paymentAmount: 3000, outstandingAmount: 0 })
await member('Dev NoPhone', `rd.${run}@example.com`, { phone: '', expiryDate: ist(2), paymentAmount: 3000, outstandingAmount: 0 })
const paid = await db.collection('member_transactions').add({ gymId: G, memberId: a.uid, memberName: 'Asha Paid', amount: 3000, method: 'Cash', status: 'PAID', created_at: now, resolved_at: now, note: 'December fee' })
const pending = await db.collection('member_transactions').add({ gymId: G, memberId: b.uid, memberName: 'Bina Dues', amount: 2000, method: 'UPI', status: 'PENDING_VERIFICATION', utr: '123456789012', created_at: now })

const browser = await chromium.launch()
const pageErrors = []
async function session() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000)
  page.on('pageerror', e => pageErrors.push(`${page.url()} :: ${e.message}`))
  return { ctx, page }
}
const TAG = { owner: 'Full command center', member: 'Your gym, in your pocket' }
async function login(page, role, email) {
  await page.goto(`${BASE}/login`)
  await page.getByRole('button', { name: new RegExp(TAG[role]) }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
}

const o = await session(); await login(o.page, 'owner', owner.email)

await step('Owner sees a Receipt button only for the confirmed payment, and it opens a correct receipt', async () => {
  await o.page.goto(`${BASE}/dashboard/payments`)
  await o.page.getByText('Asha Paid').first().waitFor()
  const links = o.page.locator('[data-testid="receipt-link"]').locator('visible=true')
  assert(await links.count() === 1, `expected 1 receipt link, got ${await links.count()}`)
  await links.first().click()
  await o.page.waitForURL(u => new URL(u).pathname === `/receipt/${paid.id}`)
  const r = o.page.locator('[data-testid="receipt"]').locator('visible=true').first(); await r.waitFor()
  const text = await r.innerText()
  for (const s of ['Receipt Gym', 'Asha Paid', '₹3,000', 'Cash', 'December fee', '27ABCDE1234F1Z5', '12 MG Road, Pune']) assert(text.includes(s), `receipt missing "${s}"`)
  assert(/RCPT-\d{8}-[A-Z0-9]{6}/.test(await o.page.getByTestId('receipt-number').innerText()), 'receipt number format')
  await o.page.getByTestId('print-receipt').waitFor()
})

await step('A pending UPI payment has no receipt', async () => {
  await o.page.goto(`${BASE}/receipt/${pending.id}`)
  await o.page.getByRole('heading', { name: 'No receipt yet' }).waitFor()
})

await step('The member sees their own receipt from Billing', async () => {
  const m = await session(); await login(m.page, 'member', a.email)
  await m.page.goto(`${BASE}/portal/billing`)
  await m.page.locator('[data-testid="receipt-link"]').first().click()
  await m.page.locator('[data-testid="receipt"]').locator('visible=true').first().waitFor()
  assert((await m.page.locator('[data-testid="receipt"]').locator('visible=true').first().innerText()).includes('₹3,000'), 'amount')
  await m.ctx.close()
})

await step("Another member and another gym's owner cannot open the receipt", async () => {
  const m = await session(); await login(m.page, 'member', b.email)
  await m.page.goto(`${BASE}/receipt/${paid.id}`); await m.page.getByRole('heading', { name: 'Receipt not found' }).waitFor()
  assert(await m.page.locator('[data-testid="receipt"]').count() === 0, 'other member saw receipt')
  await m.ctx.close()
  const x = await session(); await login(x.page, 'owner', owner2.email)
  await x.page.goto(`${BASE}/receipt/${paid.id}`); await x.page.getByRole('heading', { name: 'Receipt not found' }).waitFor()
  await x.ctx.close()
  const anon = await session(); await anon.page.goto(`${BASE}/receipt/${paid.id}`)
  await anon.page.waitForURL(u => new URL(u).pathname.startsWith('/login'), { timeout: 30000 })
  await anon.ctx.close()
})

await step('WhatsApp reminders: dues and expiring members get a correct link; others none', async () => {
  await o.page.goto(`${BASE}/members`)
  const row = (n) => o.page.locator(`li[data-member="${n}"] [data-testid="wa-reminder"]`).locator('visible=true')
  await o.page.getByText('Bina Dues').first().waitFor(); await row('Bina Dues').first().waitFor()
  const dues = await row('Bina Dues').getAttribute('href')
  assert(dues?.startsWith('https://wa.me/919811200012?text='), `dues link ${dues}`)
  const msg = decodeURIComponent(dues.split('text=')[1])
  assert(/^Hi Bina, .*₹2,000 is due/.test(msg) && msg.includes(`Receipt Gym ${run}`) && msg.includes('/portal/billing'), `dues text: ${msg}`)
  assert(await row('Bina Dues').getAttribute('target') === '_blank', 'opens in new tab')
  const soon = decodeURIComponent((await row('Chet Soon').getAttribute('href')).split('text=')[1])
  assert(/ends (on|in|tomorrow|today)/.test(soon) && (await row('Chet Soon').getAttribute('href')).includes('wa.me/919811200013'), `expiring: ${soon}`)
  assert(await row('Asha Paid').count() === 0, 'paid-up member should have no reminder')
  assert(await row('Dev NoPhone').count() === 0, 'member without phone should have no reminder')
})

await step('Owner can save a valid GST number and invalid ones are refused', async () => {
  await o.page.goto(`${BASE}/settings?tab=billing`)
  const f = o.page.getByTestId('gstin'); await f.waitFor()
  await f.fill('12345'); await f.blur()
  await o.page.getByText(/valid 15-character GST number/).waitFor()
  await f.fill('29abcde1234f1z5'); await f.blur()
  await o.page.getByText('GST number saved').waitFor()
  for (let i = 0; i < 20; i++) { if ((await db.collection('gym_settings').doc(G).get()).data().gstin === '29ABCDE1234F1Z5') break; await new Promise(r => setTimeout(r, 300)) }
  assert((await db.collection('gym_settings').doc(G).get()).data().gstin === '29ABCDE1234F1Z5', 'gstin not stored')
})

await browser.close()
if (pageErrors.length) { console.log(`\nPage errors: ${pageErrors.length}`); pageErrors.slice(0, 5).forEach(e => console.log('  ' + e.slice(0, 200))); failed++ }
console.log(`\n${passed} passed${failed ? ` — ${failed} FAILED` : ''}`)
process.exit(failed ? 1 : 0)
