// Privacy Mode (emulators + running app, see run.mjs).
// Proves hidden figures never reach the browser: every response the pages load
// (HTML, page data, server-action answers) is searched for the real values.
import crypto from 'node:crypto'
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
const run = Date.now().toString(36); const PW = 'Passw0rd!priv'; const now = new Date().toISOString()
const ist = (n = 0) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }

// Distinctive values, so a leak anywhere is unmistakable.
const SECRET = {
  revenue: ['48,317', '48317'], dues: ['7,293', '7293'], salary: ['61,234', '61234'],
  upi: ['privgym@okhdfc'], bank: ['918273645501'],
  memberPhone: ['9876504321'], memberEmail: [`pm.${run}@example.com`], trainerPhone: ['9123487650'],
}
async function gym(id, name, email, extra = {}) {
  const o = await user(email, `${name} Owner`, { role: 'owner', gymCode: id })
  await db.collection('gyms').doc(id).set({ gymCode: id, gymName: name, name, ownerUid: o.uid, email, status: 'Active', createdAt: now })
  await db.collection('gym_settings').doc(id).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', ...extra })
  await db.collection('gym_subscriptions').doc(id).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
  await db.collection('users').doc(o.uid).set({ uid: o.uid, role: 'owner', gymCode: id })
  return o
}
const G = `GYM-PRV-${run.slice(-4).toUpperCase()}`, G2 = `GYM-PV2-${run.slice(-4).toUpperCase()}`
const owner = await gym(G, `Privacy Gym ${run}`, `po.${run}@example.com`, { upi_enabled: true, upi_id: 'privgym@okhdfc', bank_enabled: true, bank_account_name: 'Privacy Gym', bank_name: 'HDFC', bank_account_number: '918273645501', bank_ifsc: 'HDFC0001234' })
const owner2 = await gym(G2, `Second Gym ${run}`, `po2.${run}@example.com`)
const m = await user(SECRET.memberEmail[0], 'Meera Private', { role: 'member', gymCode: G })
await db.collection('members').doc(m.uid).set({ gymId: G, authUid: m.uid, name: 'Meera Private', email: SECRET.memberEmail[0], phone: '9876504321', dob: '1994-03-02', emergencyContact: 'Ravi 9000011111', plan: 'Gold', status: 'Active', startDate: ist(-10), expiryDate: ist(50), paymentFee: 55316, paymentAmount: 48023, outstandingAmount: 7293, created_at: now })
await db.collection('trainers').doc(`t_${run}`).set({ gymId: G, name: 'Tara Coach', email: `pt.${run}@example.com`, phone: '9123487650', salary: 61234, status: 'Active', createdAt: now })
const tx = await db.collection('member_transactions').add({ gymId: G, memberId: m.uid, memberName: 'Meera Private', amount: 48317, method: 'Cash', status: 'PAID', created_at: now, resolved_at: now })
await db.collection('notifications').add({ gymId: G, targetRole: 'owner', title: 'Payment received', message: 'Meera Private paid ₹48,317 in cash.', createdAt: now, readBy: [] })

const browser = await chromium.launch()
const pageErrors = []
async function session() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000)
  page.on('pageerror', e => pageErrors.push(`${page.url()} :: ${e.message}`))
  const bodies = []
  page.on('response', async r => { if (r.url().startsWith(BASE) && !/\.(js|css|woff2?|png|svg|ico)(\?|$)/.test(r.url())) { try { bodies.push(await r.text()) } catch { } } })
  return { ctx, page, bodies }
}
async function login(page, email) {
  await page.goto(`${BASE}/login`)
  await page.getByRole('button', { name: /Full command center/ }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
}
const PAGES = ['/dashboard', '/analytics', '/members', '/trainers', '/dashboard/payments', '/dashboard/subscription', '/settings?tab=billing', `/receipt/${tx.id}`]
async function visitAll(s) {
  s.bodies.length = 0
  for (const p of PAGES) { await s.page.goto(`${BASE}${p}`); await s.page.waitForLoadState('networkidle').catch(() => { }) }
  await s.page.goto(`${BASE}/dashboard`); await s.page.waitForLoadState('networkidle').catch(() => { })
  await s.page.locator('button[aria-label*="otification"]').first().click().catch(() => { })
  await s.page.waitForTimeout(1500)
  return s.bodies.join('\n') + (await s.page.content())
}
const found = (text, keys) => keys.flatMap(k => SECRET[k].filter(v => text.includes(v)).map(v => `${k}=${v}`))
async function setMode(s, mode) {
  await s.page.goto(`${BASE}/dashboard`)
  await s.page.getByTestId('privacy-button').click()
  await Promise.all([s.page.waitForEvent('load'), s.page.getByTestId(`privacy-mode-${mode}`).click()])
  await s.page.getByTestId('privacy-bar').waitFor()
}
async function exitMode(s, pin) {
  await s.page.getByTestId('privacy-exit').click()
  if (pin) { await s.page.getByTestId('privacy-pin').fill(pin); await Promise.all([s.page.waitForEvent('load'), s.page.getByTestId('privacy-pin-submit').click()]) }
  else await s.page.waitForEvent('load')
  await s.page.waitForLoadState('networkidle').catch(() => { })
}
const privacyCookie = async (ctx) => (await ctx.cookies()).find(c => c.name === 'bgm_view')

const o = await session(); await login(o.page, owner.email)

await step('Normal mode: the owner sees revenue, dues, contacts, salary and payment details (the test values are real)', async () => {
  const all = await visitAll(o)
  const missing = ['revenue', 'dues', 'salary', 'upi', 'bank', 'memberPhone', 'trainerPhone'].filter(k => found(all, [k]).length === 0)
  assert(missing.length === 0, `not shown in normal mode: ${missing.join(', ')}`)
  assert(!(await o.page.getByTestId('privacy-bar').count()), 'bar shown in normal mode')
})

await step('Presentation Mode: no money or payment detail appears in any page, page data, action answer or notification', async () => {
  await setMode(o, 'presentation')
  assert(await privacyCookie(o.ctx), 'no privacy cookie')
  const all = await visitAll(o)
  const leaks = found(all, ['revenue', 'dues', 'salary', 'upi', 'bank'])
  assert(leaks.length === 0, `leaked: ${leaks.join(', ')}`)
  assert(found(all, ['memberPhone']).length > 0, 'contacts should stay visible in Presentation Mode by default')
  assert(all.includes('₹••••••'), 'masked amount not shown')
  await o.page.goto(`${BASE}/dashboard/payments`)
  await o.page.getByTestId('privacy-hidden').first().waitFor()
  await o.page.goto(`${BASE}/receipt/${tx.id}`)
  await o.page.getByText('Hidden in Presentation Mode').first().waitFor()
})

await step('Presentation Mode on a phone: the bar and Exit stay visible, nothing confidential shows', async () => {
  await o.page.setViewportSize({ width: 375, height: 800 })
  await o.page.goto(`${BASE}/dashboard`)
  await o.page.getByTestId('privacy-bar').waitFor()
  assert(await o.page.getByTestId('privacy-exit').isVisible(), 'Exit not visible at 375px')
  const overflow = await o.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert(overflow <= 1, `horizontal overflow ${overflow}px`)
  await o.page.setViewportSize({ width: 1280, height: 900 })
})

await step('Strict Privacy Mode: also hides phone numbers and e-mails of members and trainers', async () => {
  await setMode(o, 'strict')
  const all = await visitAll(o)
  const leaks = found(all, ['revenue', 'dues', 'salary', 'upi', 'bank', 'memberPhone', 'memberEmail', 'trainerPhone'])
  assert(leaks.length === 0, `leaked: ${leaks.join(', ')}`)
  assert(!all.includes('Ravi 9000011111') && !all.includes('1994-03-02'), 'emergency contact or date of birth leaked')
})

await step('Editing a member in Strict mode does not wipe the hidden phone or e-mail', async () => {
  await o.page.goto(`${BASE}/members`)
  await o.page.getByRole('button', { name: 'Actions for Meera Private' }).first().click()
  await o.page.getByRole('menuitem', { name: 'Edit details' }).click()
  await o.page.getByRole('button', { name: 'Save changes' }).click()
  await o.page.waitForTimeout(2500)
  const d = (await db.collection('members').doc(m.uid).get()).data()
  assert(d.phone === '9876504321' && d.email === SECRET.memberEmail[0], `phone/email changed: ${d.phone} ${d.email}`)
  assert(d.outstandingAmount === 7293, 'dues changed')
})

await step('The privacy cookie cannot be reused by another owner, forged or kept past its expiry', async () => {
  const c = await privacyCookie(o.ctx)
  const o2 = await session(); await login(o2.page, owner2.email)
  await o2.ctx.addCookies([{ ...c }])
  await o2.page.goto(`${BASE}/dashboard`); await o2.page.waitForLoadState('networkidle').catch(() => { })
  assert(!(await o2.page.getByTestId('privacy-bar').count()), 'another owner picked up the privacy mode')
  await o2.ctx.close()
  // Forged: a valid-looking token for this owner with a wrong signature, and an expired but correctly signed one.
  const key = crypto.createHash('sha256').update(`bgm-privacy-v1:${process.env.PAYMENT_KEYS_SECRET}`).digest()
  const sign = (p) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return `${b}.${crypto.createHmac('sha256', key).update(b).digest('base64url')}` }
  const expired = sign({ u: owner.uid, g: G, m: 'strict', h: ['finance'], x: Date.now() - 1000 })
  const forged = sign({ u: owner.uid, g: G, m: 'presentation', h: [], x: Date.now() + 600000 }).replace(/.$/, 'A')
  for (const [label, v] of [['expired', expired], ['forged', forged]]) {
    const t = await session(); await login(t.page, owner.email)
    await t.ctx.addCookies([{ ...c, value: v }])
    await t.page.goto(`${BASE}/dashboard`); await t.page.waitForLoadState('networkidle').catch(() => { })
    assert(!(await t.page.getByTestId('privacy-bar').count()), `${label} token was honoured`)
    assert((await t.page.content()).includes('48,317'), `${label} token: normal figures missing`)
    await t.ctx.close()
  }
})

await step('Exit returns to Normal in one tap (no PIN set)', async () => {
  await exitMode(o)
  assert(!(await o.page.getByTestId('privacy-bar').count()), 'still in privacy mode')
  assert(!(await privacyCookie(o.ctx)), 'cookie not cleared')
  await o.page.goto(`${BASE}/dashboard`); await o.page.waitForLoadState('networkidle').catch(() => { })
  assert((await o.page.content()).includes('48,317'), 'figures did not come back')
})

await step('With a Privacy PIN, Exit needs the PIN; a wrong PIN keeps the mode on', async () => {
  await o.page.goto(`${BASE}/settings?tab=privacy`)
  await o.page.getByTestId('privacy-pin-new').fill('2468')
  await o.page.getByTestId('privacy-pin-save').click()
  await o.page.getByText('A PIN is set.').waitFor()
  await setMode(o, 'presentation')
  await o.page.getByTestId('privacy-exit').click()
  await o.page.getByTestId('privacy-pin').fill('1111')
  await o.page.getByTestId('privacy-pin-submit').click()
  await o.page.getByText('Wrong PIN.').waitFor()
  assert(await privacyCookie(o.ctx), 'wrong PIN cleared the mode')
  await o.page.getByTestId('privacy-pin').fill('2468')
  await Promise.all([o.page.waitForEvent('load'), o.page.getByTestId('privacy-pin-submit').click()])
  assert(!(await privacyCookie(o.ctx)), 'right PIN did not exit')
})

await step('Owner settings: categories per mode are saved and applied (hide live traffic in Presentation)', async () => {
  await o.page.goto(`${BASE}/settings?tab=privacy`)
  await o.page.getByTestId('privacy-presentation-operations').check()
  await o.page.getByTestId('privacy-save').click()
  await o.page.getByText('Privacy settings saved').waitFor()
  const p = (await db.collection('users').doc(owner.uid).get()).data().privacy
  assert(p.presentation.includes('operations') && p.minutes === 60, JSON.stringify(p))
  await setMode(o, 'presentation')
  await o.page.goto(`${BASE}/attendance-logs`)
  await o.page.getByTestId('privacy-hidden').first().waitFor()
  await o.page.goto(`${BASE}/settings?tab=privacy`)
  await o.page.getByText('Exit Privacy Mode to change these settings.').waitFor()
})

await step('Signing out ends Privacy Mode; signing in again starts in Normal', async () => {
  assert(await privacyCookie(o.ctx), 'precondition: mode on')
  await o.page.goto(`${BASE}/dashboard`)
  await o.page.getByRole('button', { name: /Sign out|Log out/i }).first().click()
  await o.page.waitForURL(u => new URL(u).pathname.startsWith('/login') || new URL(u).pathname === '/', { timeout: 60000 })
  assert(!(await privacyCookie(o.ctx)), 'cookie survived sign-out')
  await login(o.page, owner.email)
  await o.page.goto(`${BASE}/dashboard`); await o.page.waitForLoadState('networkidle').catch(() => { })
  assert(!(await o.page.getByTestId('privacy-bar').count()), 'privacy bar after new sign-in')
})

await step('No page errors during the run', async () => {
  assert(pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
})

await browser.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
