// Members paying their gym: the gym's own Razorpay, and UPI / QR / bank / link
// reports (emulators + running app, see run.mjs). Razorpay itself is replaced
// by a small local fake (RAZORPAY_API_BASE_FOR_TESTS) that keeps separate
// accounts, checks keys, and signs payments exactly as Razorpay does.
import http from 'node:http'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
const { chromium } = createRequire(import.meta.url)('playwright')

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.RAZORPAY_API_BASE_FOR_TESTS) { console.error('Emulator env not set (see tests/e2e/emulator.env).'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()

let passed = 0, failed = 0
async function step(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`) }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 3).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out'); await new Promise(r => setTimeout(r, 300)) } }

// ---- Fake Razorpay --------------------------------------------------------
const run = Date.now().toString(36)
const ACCOUNTS = { [`rzp_test_Gym1Key${run}`]: `Gym1Secret${run}abc`, [`rzp_test_Gym2Key${run}`]: `Gym2Secret${run}xyz` }
const [KEY1] = Object.keys(ACCOUNTS)
const BGM_KEY = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID
if (BGM_KEY) ACCOUNTS[BGM_KEY] = process.env.RAZORPAY_KEY_SECRET
const BGM_STORED = `rzp_test_BgmStore${run}`, BGM_STORED_SECRET = `BgmStoreSecret${run}q`, BGM_HOOK = `bgm-hook-${run}-secret`
ACCOUNTS[BGM_STORED] = BGM_STORED_SECRET
const orders = new Map(), payments = new Map()
let seq = 0
const fake = http.createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); res.end(JSON.stringify(body)) }
  if (req.method === 'OPTIONS') return send(204, {})
  let body = ''; for await (const c of req) body += c
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__pay') {
    // What Razorpay Checkout does when the member pays: a captured payment and a signature.
    const { orderId, key } = JSON.parse(body || '{}')
    const o = orders.get(orderId)
    if (!o || o.key !== key) return send(400, { error: 'unknown order for this key' })
    const id = `pay_fake${++seq}${run}`
    payments.set(id, { id, order_id: orderId, amount: o.amount, currency: 'INR', status: 'captured', key })
    const signature = crypto.createHmac('sha256', ACCOUNTS[key]).update(`${orderId}|${id}`).digest('hex')
    return send(200, { paymentId: id, signature })
  }
  const [user, pass] = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':')
  if (!ACCOUNTS[user] || ACCOUNTS[user] !== pass) return send(401, { error: { description: 'Authentication failed' } })
  const p = url.pathname.replace(/^\/v1/, '')
  if (req.method === 'GET' && p === '/orders') return send(200, { items: [] })
  if (req.method === 'POST' && p === '/orders') {
    const o = JSON.parse(body); const id = `order_fake${++seq}${run}`
    orders.set(id, { ...o, id, key: user }); return send(200, { id, amount: o.amount, currency: o.currency, status: 'created' })
  }
  let m
  if ((m = p.match(/^\/orders\/([^/]+)\/payments$/))) {
    const o = orders.get(m[1]); if (!o || o.key !== user) return send(400, { error: { description: 'not found' } })
    return send(200, { items: [...payments.values()].filter(x => x.order_id === m[1]) })
  }
  if ((m = p.match(/^\/payments\/([^/]+)$/))) {
    const x = payments.get(m[1]); if (!x || x.key !== user) return send(400, { error: { description: 'not found' } })
    return send(200, x)
  }
  return send(404, { error: { description: 'unknown' } })
})
const fakePort = Number(new URL(process.env.RAZORPAY_API_BASE_FOR_TESTS).port)
await new Promise(r => fake.listen(fakePort, '127.0.0.1', r))

// Razorpay Checkout in the browser is replaced by this script. localStorage
// 'fakeRzp' chooses: pay (normal), forge (bad signature) or dismiss (pays,
// then the tab is closed before BGM is told).
const CHECKOUT = `window.Razorpay = function (o) { this.on = function () {}; this.open = async function () {
  const mode = localStorage.getItem('fakeRzp') || 'pay'
  const r = await fetch('http://127.0.0.1:${fakePort}/__pay', { method: 'POST', body: JSON.stringify({ orderId: o.order_id, key: o.key }) }).then(r => r.json())
  window.__lastPay = r
  if (mode === 'dismiss') return o.modal.ondismiss()
  o.handler({ razorpay_order_id: o.order_id, razorpay_payment_id: r.paymentId, razorpay_signature: mode === 'forge' ? 'ab'.repeat(32) : r.signature })
} }`

// ---- Data -----------------------------------------------------------------
await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const PW = 'Passw0rd!gway'; const now = new Date().toISOString()
const ist = (n = 0) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
async function gym(id, name, email) {
  const o = await user(email, `${name} Owner`, { role: 'owner', gymCode: id })
  await db.collection('gyms').doc(id).set({ gymCode: id, gymName: name, name, ownerUid: o.uid, email, status: 'Active', createdAt: now })
  await db.collection('gym_settings').doc(id).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR' })
  await db.collection('gym_subscriptions').doc(id).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
  await db.collection('users').doc(o.uid).set({ uid: o.uid, role: 'owner', gymCode: id })
  return o
}
const G = `GYM-PAY-${run.slice(-4).toUpperCase()}`, G2 = `GYM-PY2-${run.slice(-4).toUpperCase()}`
const owner = await gym(G, `Pay Gym ${run}`, `po.${run}@example.com`)
const owner2 = await gym(G2, `Other Pay Gym ${run}`, `po2.${run}@example.com`)
async function member(gymId, name, email, due) {
  const u = await user(email, name, { role: 'member', gymCode: gymId })
  await db.collection('members').doc(u.uid).set({ gymId, authUid: u.uid, name, email, plan: 'Gold', status: 'Active', startDate: ist(-10), expiryDate: ist(20), paymentFee: 3000, paymentAmount: 3000 - due, outstandingAmount: due, payment_status: 'Partial', created_at: now })
  return u
}
const mA = await member(G, 'Anu Online', `pa.${run}@example.com`, 1500)
const mB = await member(G, 'Bala Webhook', `pb.${run}@example.com`, 800)
const mC = await member(G, 'Chitra Bank', `pc.${run}@example.com`, 1200)
const mD = await member(G, 'Dinesh Forge', `pd.${run}@example.com`, 900)
const mE = await member(G, 'Esha Reconcile', `pe.${run}@example.com`, 700)
await member(G2, 'Zed Other', `pz.${run}@example.com`, 500)

const browser = await chromium.launch()
const pageErrors = []
async function session(mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } })
  await ctx.route('https://checkout.razorpay.com/v1/checkout.js', r => r.fulfill({ contentType: 'application/javascript', body: CHECKOUT }))
  const page = await ctx.newPage(); page.setDefaultNavigationTimeout(90000); page.setDefaultTimeout(30000)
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
const V = (page, sel) => page.locator(sel).locator('visible=true').first()
const tx = async (memberId) => (await db.collection('member_transactions').where('memberId', '==', memberId).get()).docs.map(d => ({ id: d.id, ...d.data() }))
const dueOf = async (uid) => (await db.collection('members').doc(uid).get()).data().outstandingAmount

const o = await session(); await login(o.page, 'owner', owner.email)
await o.page.goto(`${BASE}/settings?tab=billing`)

await step('Owner: wrong Razorpay keys are refused and nothing is saved', async () => {
  await V(o.page, '[data-testid="gateway-connect"]').click()
  await V(o.page, '[data-testid="gateway-key-id"]').fill(KEY1)
  await V(o.page, '[data-testid="gateway-key-secret"]').fill('WrongSecret12345')
  await V(o.page, '[data-testid="gateway-save"]').click()
  await o.page.getByText('Razorpay did not accept these keys').first().waitFor()
  assert(!(await db.collection('gym_payment_gateways').doc(G).get()).exists, 'gateway must not be saved')
})

await step('Owner: correct keys connect in test mode; the secret is stored encrypted only', async () => {
  const bodies = []
  const grab = async (r) => { try { bodies.push(await r.text()) } catch { /* redirects, aborted */ } }
  o.page.on('response', grab)
  await V(o.page, '[data-testid="gateway-key-secret"]').fill(ACCOUNTS[KEY1])
  await V(o.page, '[data-testid="gateway-save"]').click()
  await V(o.page, '[data-testid="gateway-connected"]').waitFor()
  await o.page.getByText('Test mode — no real money').first().waitFor()
  const g = (await db.collection('gym_payment_gateways').doc(G).get()).data()
  assert(g.keyId === KEY1 && g.gymId === G && g.enabled === true, JSON.stringify({ keyId: g.keyId, enabled: g.enabled }))
  const everything = JSON.stringify(g) + JSON.stringify((await db.collection('gym_settings').doc(G).get()).data())
  assert(!everything.includes(ACCOUNTS[KEY1]), 'plain key secret found in the database')
  assert(/^v1:/.test(g.keySecretEnc), 'secret not sealed')
  await o.page.locator('[role="dialog"]').waitFor({ state: 'detached' })
  o.page.off('response', grab)
  assert(bodies.length > 0 && !bodies.some(t => t.includes(ACCOUNTS[KEY1])), 'the server sent the secret back')
  assert(!(await o.page.content()).includes(ACCOUNTS[KEY1]), 'secret left on the page')
})

await step('Owner: turns on UPI, bank transfer and a payment link, and uploads a QR image', async () => {
  const on = async (id) => { const s = V(o.page, `[data-testid="${id}"]`); if ((await s.getAttribute('aria-checked')) !== 'true') await s.click() }
  const type = async (id, value) => { const f = V(o.page, `[data-testid="${id}"]`); await f.fill(value); await f.press('Enter') }
  await on('upi-enabled'); await type('upi-id', 'paygym@okhdfcbank')
  await on('bank-enabled'); await type('bank-name', 'Pay Gym LLP'); await type('bank-account', '12345 6789 0123'); await type('bank-ifsc', 'hdfc0001234')
  await on('paylink-enabled'); await type('paylink-url', 'http://not-secure.example.com')
  await o.page.getByText('The link must start with https://').first().waitFor()
  await type('paylink-url', 'https://rzp.io/l/paygym')
  const png = await o.page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 240; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 240); x.fillStyle = '#000'; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) if ((i * 7 + j * 3) % 5 < 2) x.fillRect(i * 20, j * 20, 20, 20); return c.toDataURL('image/png').split(',')[1] })
  await o.page.locator('[data-testid="qr-file"]').setInputFiles({ name: 'qr.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await V(o.page, '[data-testid="qr-image"]').waitFor()
  const s = await until(async () => { const d = (await db.collection('gym_settings').doc(G).get()).data(); return d.paylink_url && d.bank_ifsc && d.payment_qr?.url && d }, 15000)
  assert(s.upi_id === 'paygym@okhdfcbank' && s.upi_enabled, 'upi')
  assert(s.bank_account_number === '1234567890123' && s.bank_ifsc === 'HDFC0001234' && s.bank_enabled, `bank ${s.bank_account_number} ${s.bank_ifsc}`)
  assert(s.paylink_url === 'https://rzp.io/l/paygym' && s.paylink_enabled, 'link')
  assert(s.payment_qr_enabled && s.payment_qr.path.startsWith(`gym-payments/${G}/`), 'qr path')
})

const a = await session(true); await login(a.page, 'member', mA.email)

await step('Member sees Pay online plus UPI (QR with amount), QR image, bank and link options', async () => {
  await a.page.goto(`${BASE}/portal/billing`)
  assert((await V(a.page, '[data-testid="member-due"]').innerText()).includes('1,500'), 'due')
  await a.page.getByRole('button', { name: /Pay ₹1,500/ }).first().waitFor()
  await V(a.page, '[data-testid="upi-qr"]').waitFor()
  assert(await V(a.page, '[data-testid="gym-upi-id"]').inputValue() === 'paygym@okhdfcbank', 'upi id')
  const upiHref = await a.page.locator('a[href^="upi://pay"]').first().getAttribute('href')
  assert(upiHref.includes('am=1500.00') && upiHref.includes('pa=paygym%40okhdfcbank'), upiHref)
  await V(a.page, '[data-testid="method-qr-code"]').click(); await V(a.page, '[data-testid="gym-qr-image"]').waitFor()
  await V(a.page, '[data-testid="method-bank-transfer"]').click()
  const bank = await V(a.page, '[data-testid="gym-bank"]').innerText()
  assert(bank.includes('1234567890123') && bank.includes('HDFC0001234') && bank.includes('Pay Gym LLP'), bank)
  await V(a.page, '[data-testid="method-payment-link"]').click()
  assert(await V(a.page, '[data-testid="gym-paylink"]').getAttribute('href') === 'https://rzp.io/l/paygym', 'link')
})

await step('Online payment goes to the gym\'s Razorpay, is verified on the server and clears the dues', async () => {
  await a.page.getByRole('button', { name: /Pay ₹1,500/ }).first().click()
  await a.page.getByText('Payment confirmed').first().waitFor()
  await until(async () => (await dueOf(mA.uid)) === 0)
  const t = (await tx(mA.uid)).find(x => x.status === 'PAID')
  assert(t && t.gateway === 'gym' && t.gatewayKeyId === KEY1 && t.method === 'Razorpay' && t.amount === 1500, JSON.stringify(t))
  assert(orders.get(t.id)?.key === KEY1, 'order was not created on the gym\'s own account')
  assert(orders.get(t.id).amount === 150000, 'order amount must be the server-side balance')
  const notes = (await db.collection('notifications').where('gymId', '==', G).get()).docs.map(d => d.data().title)
  assert(notes.includes('Payment received'), 'owner not notified')
})

const d = await session(true); await login(d.page, 'member', mD.email)
await step('A forged payment signature is rejected and the dues stay', async () => {
  await d.page.goto(`${BASE}/portal/billing`)
  await d.page.evaluate(() => localStorage.setItem('fakeRzp', 'forge'))
  await d.page.getByRole('button', { name: /Pay ₹900/ }).first().click()
  await d.page.getByText('Invalid payment signature').first().waitFor()
  assert((await dueOf(mD.uid)) === 900, 'dues changed')
  assert(!(await tx(mD.uid)).some(x => x.status === 'PAID'), 'marked paid')
})

const b = await session(true); await login(b.page, 'member', mB.email)
let bOrder, bPay
await step('Owner saves a webhook secret; the gym webhook confirms a payment whose tab was closed', async () => {
  await o.page.getByRole('button', { name: 'Set up webhook' }).first().click()
  await V(o.page, '[data-testid="webhook-secret"]').fill(`whsec-${run}-gym1`)
  await o.page.getByRole('button', { name: /^Save$/ }).first().click()
  await o.page.getByText('Webhook secret saved').first().waitFor()
  await b.page.goto(`${BASE}/portal/billing`)
  await b.page.evaluate(() => localStorage.setItem('fakeRzp', 'dismiss'))
  await b.page.getByRole('button', { name: /Pay ₹800/ }).first().click()
  bPay = await until(() => b.page.evaluate(() => window.__lastPay))
  bOrder = payments.get(bPay.paymentId).order_id
  assert((await dueOf(mB.uid)) === 800, 'should not be paid before the webhook')
  const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: bPay.paymentId, order_id: bOrder, amount: 80000, status: 'captured' } } } })
  const sign = (s) => crypto.createHmac('sha256', s).update(event).digest('hex')
  const post = (gymId, sig) => fetch(`${BASE}/api/webhooks/razorpay/gym/${gymId}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: event })
  assert((await post(G, sign('wrong-secret'))).status === 400, 'bad signature accepted')
  assert((await post(G2, sign(`whsec-${run}-gym1`))).status === 404, 'gym without a webhook must 404')
  assert((await dueOf(mB.uid)) === 800, 'rejected webhooks changed dues')
  const ok = await post(G, sign(`whsec-${run}-gym1`)); assert(ok.status === 200, `status ${ok.status}`)
  await until(async () => (await dueOf(mB.uid)) === 0)
  const again = await post(G, sign(`whsec-${run}-gym1`)); assert(again.status === 200, 'replay')
  assert((await dueOf(mB.uid)) === 0 && (await tx(mB.uid)).filter(x => x.status === 'PAID').length === 1, 'replay applied twice')
})

await step('A refund through the gym webhook puts the dues back', async () => {
  const event = JSON.stringify({ event: 'refund.processed', payload: { refund: { entity: { payment_id: bPay.paymentId } }, payment: { entity: { id: bPay.paymentId, order_id: bOrder } } } })
  const r = await fetch(`${BASE}/api/webhooks/razorpay/gym/${G}`, { method: 'POST', headers: { 'x-razorpay-signature': crypto.createHmac('sha256', `whsec-${run}-gym1`).update(event).digest('hex') }, body: event })
  assert(r.status === 200, `status ${r.status}`)
  await until(async () => (await dueOf(mB.uid)) === 800)
  assert((await tx(mB.uid)).find(x => x.id === bOrder).status === 'REFUNDED', 'not refunded')
})

const e = await session(true); await login(e.page, 'member', mE.email)
await step('Without a webhook, an interrupted payment is found again when the member reopens Payments', async () => {
  await e.page.goto(`${BASE}/portal/billing`)
  await e.page.evaluate(() => localStorage.setItem('fakeRzp', 'dismiss'))
  await e.page.getByRole('button', { name: /Pay ₹700/ }).first().click()
  await until(() => e.page.evaluate(() => window.__lastPay))
  assert((await dueOf(mE.uid)) === 700, 'paid too early')
  await e.page.reload()
  await until(async () => (await dueOf(mE.uid)) === 0)
  assert((await V(e.page, '[data-testid="member-due"]').innerText()).includes('0'), 'screen still shows dues')
  assert((await tx(mE.uid)).find(x => x.status === 'PAID')?.source === 'reconcile', 'not marked as reconciled')
})

const c = await session(true); await login(c.page, 'member', mC.email)
await step('Bank transfer report waits for the owner; confirming keeps the method and clears the dues', async () => {
  await c.page.goto(`${BASE}/portal/billing`)
  await V(c.page, '[data-testid="method-bank-transfer"]').click()
  await V(c.page, '[data-testid="utr"]').fill('HDFCN52026123456')
  await V(c.page, '[data-testid="report-upi"]').click()
  await V(c.page, '[data-testid="upi-pending"]').waitFor()
  const t = (await tx(mC.uid)).find(x => x.status === 'PENDING_VERIFICATION')
  assert(t && t.method === 'Bank Transfer' && t.utr === 'HDFCN52026123456' && t.amount === 1200, JSON.stringify(t))
  assert((await dueOf(mC.uid)) === 1200, 'a report must not change dues')
  assert(await V(c.page, '[data-testid="report-upi"]').isDisabled(), 'second report must be blocked')
  await o.page.goto(`${BASE}/dashboard/payments`)
  const row = o.page.locator('[data-testid="pending-upi"] li').filter({ hasText: 'Chitra Bank' }).locator('visible=true').first()
  assert((await row.innerText()).includes('Bank Transfer'), 'owner does not see the method')
  await row.getByRole('button', { name: 'Confirm received' }).click()
  await until(async () => (await dueOf(mC.uid)) === 0)
  const done = (await tx(mC.uid)).find(x => x.id === t.id)
  assert(done.status === 'PAID' && done.method === 'Bank Transfer', JSON.stringify(done))
})

await step('Another gym\'s owner cannot see or use this gym\'s gateway', async () => {
  const o2 = await session(); await login(o2.page, 'owner', owner2.email)
  await o2.page.goto(`${BASE}/settings?tab=billing`)
  await V(o2.page, '[data-testid="gateway-connect"]').waitFor()
  assert(!(await o2.page.content()).includes(KEY1), 'other gym\'s key id leaked')
  await o2.ctx.close()
})

await step('Pausing and disconnecting hides Pay online; keys are deleted', async () => {
  await o.page.goto(`${BASE}/settings?tab=billing`)
  await V(o.page, '[data-testid="gateway-enabled"]').click()
  await until(async () => (await db.collection('gym_payment_gateways').doc(G).get()).data().enabled === false)
  await d.page.evaluate(() => localStorage.removeItem('fakeRzp')); await d.page.reload()
  await V(d.page, '[data-testid="member-due"]').waitFor()
  assert(await d.page.getByRole('button', { name: /Pay ₹900/ }).count() === 0, 'Pay online still shown while paused')
  await V(o.page, '[data-testid="gateway-disconnect"]').click()
  await V(o.page, '[data-testid="confirm-disconnect"]').click()
  await V(o.page, '[data-testid="gateway-connect"]').waitFor()
  assert(!(await db.collection('gym_payment_gateways').doc(G).get()).exists, 'keys not deleted')
})

await step('Gym pays BGM (keys from AWS settings): the subscription order uses BGM\'s own account, not the gym\'s, and activates the plan', async () => {
  assert(BGM_KEY, 'BGM test keys missing from emulator.env')
  await o.page.goto(`${BASE}/dashboard/subscription`)
  await o.page.evaluate(() => localStorage.removeItem('fakeRzp'))
  await o.page.getByRole('button', { name: /^(Activate|Renew)/ }).first().click()
  await o.page.getByText('Your subscription is active').first().waitFor({ timeout: 45000 })
  const logs = (await db.collection('payment_logs').where('gymId', '==', G).get()).docs.map(x => ({ id: x.id, ...x.data() }))
  const paid = logs.find(l => l.status === 'captured')
  assert(paid, `no paid subscription log: ${JSON.stringify(logs.map(l => l.status))}`)
  assert(orders.get(paid.id)?.key === BGM_KEY, 'subscription order was not made on BGM\'s account')
  assert(paid.includesRegistrationFee === true && paid.amountInPaise === orders.get(paid.id).amount, 'amount / registration fee')
  const sub = (await db.collection('gym_subscriptions').doc(G).get()).data()
  assert(sub.registrationFeePaid === true && sub.status !== 'Trial', JSON.stringify({ status: sub.status, reg: sub.registrationFeePaid }))
  assert(!(await tx(mA.uid)).some(t => t.id === paid.id), 'subscription must not appear as a member payment')
})

const adminUser = await user(`pad.${run}@example.com`, 'Pay Admin', { role: 'super_admin' })
const sa = await session(); await login(sa.page, 'owner', adminUser.email)
const saBodies = []
sa.page.on('response', async r => { try { if (r.request().method() === 'POST') saBodies.push(await r.text()) } catch { } })

await step('Super Admin: BGM\'s Razorpay keys are checked, then stored encrypted; the secret never comes back', async () => {
  await sa.page.goto(`${BASE}/super-admin/settings`)
  await V(sa.page, '[data-testid="bgm-gateway-connect"]').click()
  await V(sa.page, '[data-testid="gateway-key-id"]').fill(BGM_STORED)
  await V(sa.page, '[data-testid="gateway-key-secret"]').fill('WrongSecret12345')
  await V(sa.page, '[data-testid="gateway-save"]').click()
  await sa.page.getByText('Razorpay did not accept these keys').first().waitFor()
  assert(!(await db.collection('platform_payment_gateway').doc('bgm').get()).exists, 'wrong keys must not be saved')
  await V(sa.page, '[data-testid="gateway-key-secret"]').fill(BGM_STORED_SECRET)
  await sa.page.getByText('Webhook secret (optional').first().click()
  await sa.page.getByLabel('Webhook secret').locator('visible=true').first().fill(BGM_HOOK)
  await V(sa.page, '[data-testid="gateway-save"]').click()
  await V(sa.page, '[data-testid="bgm-gateway-connected"]').waitFor()
  await sa.page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => { })
  const g = (await db.collection('platform_payment_gateway').doc('bgm').get()).data()
  assert(g.keyId === BGM_STORED && g.keySecretEnc?.startsWith('v1:') && !JSON.stringify(g).includes(BGM_STORED_SECRET) && !JSON.stringify(g).includes(BGM_HOOK), 'stored without encryption')
  await sa.page.reload(); await V(sa.page, '[data-testid="bgm-gateway-connected"]').waitFor()
  assert(!saBodies.some(t => t.includes(BGM_STORED_SECRET) || t.includes(BGM_HOOK)), 'secret sent back to the browser')
  assert(!(await db.collection('gym_payment_gateways').doc('bgm').get()).exists, 'must not be stored with the gyms\' keys')
})

await step('Gym pays BGM (keys saved in Super Admin): they take priority over AWS settings and activate the plan', async () => {
  const o2 = await session(); await login(o2.page, 'owner', owner2.email)
  await o2.page.goto(`${BASE}/dashboard/subscription`)
  await o2.page.getByRole('button', { name: /^(Activate|Renew)/ }).first().click()
  await o2.page.getByText('Your subscription is active').first().waitFor({ timeout: 45000 })
  const paid = (await db.collection('payment_logs').where('gymId', '==', G2).get()).docs.map(x => ({ id: x.id, ...x.data() })).find(l => l.status === 'captured')
  assert(paid, 'no paid subscription log for the second gym')
  assert(orders.get(paid.id)?.key === BGM_STORED && paid.gatewayKeyId === BGM_STORED, `order made on ${orders.get(paid.id)?.key}, not the stored keys`)
  const sub = (await db.collection('gym_subscriptions').doc(G2).get()).data()
  assert(sub.status !== 'Trial' && sub.registrationFeePaid === true, JSON.stringify({ status: sub.status }))
  await o2.ctx.close()
})

await step('BGM webhook: accepts the secret saved in Super Admin, refuses the old one', async () => {
  const body = JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: 'pay_none', order_id: 'order_none', status: 'failed' } } } })
  const post = (secret) => fetch(`${BASE}/api/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': crypto.createHmac('sha256', secret).update(body).digest('hex') }, body })
  assert((await post(BGM_HOOK)).status === 200, 'stored webhook secret refused')
  assert((await post(process.env.RAZORPAY_WEBHOOK_SECRET)).status === 400, 'old AWS webhook secret still accepted')
  assert((await db.collection('platform_payment_gateway').doc('bgm').get()).data().lastWebhookAt, 'last webhook time not recorded')
})

await step('Super Admin: disconnecting removes BGM\'s stored keys', async () => {
  await V(sa.page, '[data-testid="bgm-gateway-disconnect"]').click()
  await V(sa.page, '[data-testid="bgm-confirm-disconnect"]').click()
  await V(sa.page, '[data-testid="bgm-gateway-connect"]').waitFor()
  assert(!(await db.collection('platform_payment_gateway').doc('bgm').get()).exists, 'keys not deleted')
})

if (pageErrors.length) { failed++; console.log(`FAIL  no page errors\n      ${pageErrors.slice(0, 3).join('\n      ')}`) } else { passed++; console.log('PASS  no page errors') }
await browser.close(); fake.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
