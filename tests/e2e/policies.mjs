// Razorpay website checks: Contact page with BGM's business details, and the
// policy pages (privacy, terms, cancellation & refunds, shipping & delivery).
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
const { chromium } = createRequire(import.meta.url)('playwright')

if (!process.env.FIRESTORE_EMULATOR_HOST) { console.error('Emulator env not set (see tests/e2e/emulator.env).'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()
let passed = 0, failed = 0
async function step(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`) }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 3).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await new Promise(r => setTimeout(r, 500)) } }

const run = Date.now().toString(36), PW = 'Passw0rd!policy'
await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const admin = await auth.createUser({ email: `pol.${run}@example.com`, password: PW, displayName: 'Policy Admin' })
await auth.setCustomUserClaims(admin.uid, { role: 'super_admin' })
const NAME = `Test Fitness Software ${run}`
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage()
page.setDefaultTimeout(30000); page.setDefaultNavigationTimeout(90000)
const errors = []; page.on('pageerror', e => errors.push(e.message))
const V = (sel) => page.locator(sel).locator('visible=true').first()

await step('Super Admin: business details are validated, then saved', async () => {
  await page.goto(`${BASE}/login`)
  await page.getByRole('button', { name: /Full command center/ }).click()
  await page.locator('input[type="email"]').fill(admin.email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click(); await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
  await page.goto(`${BASE}/super-admin/settings`)
  await V('[data-testid="biz-name"]').fill(NAME)
  await V('[data-testid="biz-email"]').fill(`help.${run}@example.com`)
  await V('[data-testid="biz-phone"]').fill('12')
  await V('[data-testid="biz-address"]').fill('12 Test Road, Andheri East, Mumbai, Maharashtra 400069')
  await V('[data-testid="biz-save"]').click()
  await page.getByText('Enter a valid phone number').first().waitFor()
  assert(!(await db.collection('platform_settings').doc('business').get()).data()?.legalName?.includes(run), 'invalid details saved')
  await V('[data-testid="biz-phone"]').fill('+91 98765 43210')
  await V('[data-testid="biz-save"]').click()
  await until(async () => (await db.collection('platform_settings').doc('business').get()).data()?.legalName === NAME)
})

await step('Contact page shows the business name, address, phone and e-mail', async () => {
  await until(async () => { await page.goto(`${BASE}/contact`); return (await page.getByText(NAME).count()) > 0 })
  for (const t of ['Andheri East', '+91 98765 43210', `help.${run}@example.com`]) assert(await page.getByText(t).count() > 0, `missing ${t}`)
})

await step('Every policy page loads and names the business; none links to gymos.app', async () => {
  for (const [p, h] of [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service'], ['/refund', 'Cancellation & Refund Policy'], ['/shipping', 'Shipping & Delivery Policy'], ['/security', null]]) {
    const r = await page.goto(`${BASE}${p}`); assert(r.status() === 200, `${p} ${r.status()}`)
    if (h) assert(await page.getByRole('heading', { name: h }).count() > 0, `${p} heading`)
    await until(async () => { await page.reload(); return (await page.getByText(`BGM is operated by ${NAME}`).count()) > 0 })
    assert(!(await page.content()).includes('support@gymos.app'), `${p} still shows support@gymos.app`)
  }
  await page.goto(`${BASE}/privacy-policy`); await page.waitForURL(u => new URL(u).pathname === '/privacy', { timeout: 15000 })
})

await step('Home page footer links to all policy pages and Contact', async () => {
  await page.goto(`${BASE}/`); await page.locator('footer a[href="/contact"]').first().waitFor({ timeout: 30000 })
  for (const h of ['/privacy', '/terms', '/refund', '/shipping', '/contact']) assert(await page.locator(`footer a[href="${h}"]`).count() > 0, `footer missing ${h}`)
  assert(!(await page.locator('footer').allInnerTexts()).join(' ').includes('gymos.app'), 'footer still shows gymos.app')
  const w = await page.evaluate(() => document.documentElement.scrollWidth); assert(w <= 391, `horizontal overflow ${w}`)
})

if (errors.length) { failed++; console.log(`FAIL  no page errors\n      ${errors.slice(0, 3).join('\n      ')}`) } else { passed++; console.log('PASS  no page errors') }
await browser.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
