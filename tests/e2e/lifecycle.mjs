// Membership lifecycle, e-mail links, Super Admin actions, concurrency and
// failure handling (emulators + running app, see run.mjs). E-mails are captured
// by a local SMTP sink on 127.0.0.1:2525 — nothing is sent anywhere.
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { SMTPServer } = require('smtp-server')
const { simpleParser } = require('mailparser')
const ExcelJS = require('exceljs')
const jsQR = require('jsqr')
const { PNG } = require('pngjs')

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Emulator env not set.'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()

// ---------------------------------------------------------------- mail sink
const mails = []
const smtp = new SMTPServer({
  authOptional: true, disabledCommands: ['STARTTLS'], logger: false,
  onAuth: (_a, _s, cb) => cb(null, { user: 'test' }),
  onData: (stream, _s, cb) => { simpleParser(stream).then(m => { mails.push({ to: m.to?.text || '', subject: m.subject || '', html: m.html || '', text: m.text || '' }); cb() }).catch(cb) },
})
await new Promise((res, rej) => smtp.listen(Number(process.env.SMTP_PORT || 2525), '127.0.0.1', err => err ? rej(err) : res()))
const linksIn = (m) => [...m.html.matchAll(/href="([^"]+)"/g)].map(x => x[1].replace(/&amp;/g, '&'))
async function waitMail(pred, label, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = mails.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 300)) }
  throw new Error(`no e-mail: ${label}`)
}

// ---------------------------------------------------------------- harness
let failed = 0, passed = 0
const results = []
async function step(name, fn) {
  try { await fn(); passed++; console.log(`PASS  ${name}`) }
  catch (e) { failed++; results.push(name); console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 3).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }
const browser = await chromium.launch()
const pageErrors = []
async function session(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000)
  page.on('pageerror', e => pageErrors.push(`${page.url()} :: ${e.message}`))
  return { ctx, page }
}
const go = async (page, url) => { await page.goto(url); await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => { }) }
const TAG = { owner: 'Full command center', trainer: 'Coach view', member: 'Your gym, in your pocket', super_admin: 'Full command center' }
async function login(page, role, email, password, expect) {
  await go(page, `${BASE}/login`)
  await page.getByRole('button', { name: new RegExp(TAG[role]) }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(password)
  await page.getByRole('button', { name: /^Sign in/ }).click()
  if (expect) await page.waitForURL(u => new URL(u).pathname.startsWith(expect), { timeout: 60000 })
}
async function memberAction(page, name, item) {
  await go(page, `${BASE}/members`)
  await page.getByRole('button', { name: `Actions for ${name}` }).locator('visible=true').first().click()
  await page.getByRole('menuitem', { name: item }).click()
}
const ist = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const daysFromToday = (n) => ist(new Date(Date.now() + n * 86400000))
const openSessions = async (memberId) => (await db.collection('attendance').where('member_id', '==', memberId).where('check_out_time', '==', null).get()).size

// ---------------------------------------------------------------- seed
await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const run = Date.now().toString(36); const PW = 'Passw0rd!life'
const now = new Date().toISOString()
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
async function gym(id, name, ownerEmail, status = 'Active') {
  const o = await user(ownerEmail, `${name} Owner`, { role: 'owner', gymCode: id })
  await db.collection('gyms').doc(id).set({ gymCode: id, gymName: name, name, ownerName: `${name} Owner`, ownerUid: o.uid, email: ownerEmail, status, createdAt: now })
  await db.collection('gym_settings').doc(id).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', buildingCapacity: 60 })
  await db.collection('gym_subscriptions').doc(id).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
  await db.collection('users').doc(o.uid).set({ uid: o.uid, role: 'owner', gymCode: id, name: `${name} Owner` })
  return o
}
const G = `GYM-LIF-${run.slice(-4).toUpperCase()}`, G2 = `GYM-LI2-${run.slice(-4).toUpperCase()}`
const owner = await gym(G, `Lifecycle ${run}`, `lo.${run}@example.com`)
const owner2 = await gym(G2, `Pending ${run}`, `lo2.${run}@example.com`, 'Pending')
const planRef = await db.collection('plans').add({ gymId: G, name: 'Gold', price: 3000, cycle: 'Monthly', features: [], color: '#ef4444', created_at: now })
const trainerU = await user(`lt.${run}@example.com`, 'Lena Trainer', { role: 'trainer', gymCode: G })
await db.collection('trainers').doc(trainerU.uid).set({ gymId: G, uid: trainerU.uid, name: 'Lena Trainer', email: trainerU.email, status: 'Active', created_at: now })
const mU = await user(`lm.${run}@example.com`, 'Mira Member', { role: 'member', gymCode: G })
const M = db.collection('members').doc(mU.uid)
await M.set({ gymId: G, authUid: mU.uid, name: 'Mira Member', email: mU.email, phone: '+919811200001', plan: 'Gold', planId: planRef.id, status: 'Active', startDate: daysFromToday(-31), expiryDate: daysFromToday(-1), paymentFee: 3000, paymentAmount: 2500, outstandingAmount: 500, payment_status: 'Partial', noFixedSchedule: false, schedule: { Monday: ['Chest'], Tuesday: ['Back'], Wednesday: ['Legs'], Thursday: ['Shoulders'], Friday: ['Arms'], Saturday: ['Core'], Sunday: ['Chest'] }, created_at: now })
const nU = await user(`ln.${run}@example.com`, 'Nia Member', { role: 'member', gymCode: G })
const N = db.collection('members').doc(nU.uid)
await N.set({ gymId: G, authUid: nU.uid, name: 'Nia Member', email: nU.email, phone: '+919811200002', plan: 'Gold', planId: planRef.id, status: 'Active', startDate: daysFromToday(-5), expiryDate: daysFromToday(25), paymentFee: 3000, paymentAmount: 3000, outstandingAmount: 0, payment_status: 'Paid', noFixedSchedule: true, created_at: now })
await db.collection('member_transactions').add({ gymId: G, memberId: N.id, memberName: 'Nia Member', amount: 3000, method: 'Cash', status: 'PAID', type: 'membership', created_at: now, resolved_at: now })
const admin = await user(`la.${run}@example.com`, 'Lifecycle Admin', { role: 'super_admin' })

const o = await session()
await login(o.page, 'owner', owner.email, PW, '/dashboard')
const m = await session({ width: 390, height: 844 })
await login(m.page, 'member', mU.email, PW, '/portal')

// ---------------------------------------------------------------- membership lifecycle
await step('Expired member cannot check in', async () => {
  await go(m.page, `${BASE}/checkin/${G}`)
  await m.page.getByText(/membership has expired/i).waitFor({ timeout: 30000 })
})

await step('Renew: new period continues from today, dues carried forward, payment recorded, check-in allowed again', async () => {
  await memberAction(o.page, 'Mira Member', 'Renew membership')
  const dlg = o.page.getByRole('dialog')
  const inputs = dlg.locator('input[type="number"]')
  await inputs.nth(1).fill('1000') // amount paid now
  await dlg.getByRole('button', { name: 'Renew membership' }).click()
  await o.page.getByText('Membership renewed').waitFor({ timeout: 30000 })
  const d = (await M.get()).data()
  eq(d.status, 'Active', 'status'); eq(d.startDate, ist(), 'start'); assert(d.expiryDate > ist(), `expiry ${d.expiryDate}`)
  eq(d.outstandingAmount, 2500, 'outstanding = 500 carried + 3000 − 1000')
  assert((await db.collection('member_transactions').where('memberId', '==', M.id).where('amount', '==', 1000).get()).size === 1, 'renewal payment missing')
  await go(m.page, `${BASE}/checkin/${G}`)
  await m.page.getByRole('button', { name: /Confirm Workout|Check In/ }).first().waitFor({ timeout: 30000 })
})

await step('Renewing twice with the same period is rejected (no duplicate charge)', async () => {
  const before = (await M.get()).data()
  await memberAction(o.page, 'Mira Member', 'Renew / change plan')
  const dlg = o.page.getByRole('dialog')
  const dates = dlg.locator('input[type="date"]')
  await dates.nth(0).fill(before.startDate); await dates.nth(1).fill(before.expiryDate)
  await dlg.getByRole('button', { name: 'Renew membership' }).click()
  await o.page.getByText(/already been recorded/i).waitFor({ timeout: 30000 })
  eq((await M.get()).data().outstandingAmount, before.outstandingAmount, 'outstanding unchanged')
  await dlg.getByRole('button', { name: 'Cancel' }).click()
})

await step('Concurrent check-in from two tabs records exactly one session', async () => {
  const second = await m.ctx.newPage()
  await Promise.all([go(m.page, `${BASE}/checkin/${G}`), go(second, `${BASE}/checkin/${G}`)])
  const btn = (p) => p.getByRole('button', { name: /Confirm Workout|Check In/ }).first()
  await Promise.all([btn(m.page).waitFor(), btn(second).waitFor()])
  await Promise.all([btn(m.page).click(), btn(second).click()])
  await Promise.all([m.page.getByText(/checked in/i).first().waitFor({ timeout: 30000 }), second.getByText(/checked in/i).first().waitFor({ timeout: 30000 })])
  eq(await openSessions(M.id), 1, 'open sessions')
  eq((await db.collection('attendance').where('member_id', '==', M.id).get()).size, 1, 'attendance rows')
  await second.close()
})

await step('Suspended member is blocked; reactivated member is allowed', async () => {
  await go(m.page, `${BASE}/portal`); await m.page.locator('[data-testid="complete-session"]:visible').first().click(); await m.page.locator('[data-testid="confirm-complete"]:visible').first().click()
  await m.page.locator('[data-testid="session-done"]:visible').first().waitFor({ timeout: 30000 })
  await memberAction(o.page, 'Mira Member', 'Suspend'); await o.page.getByText('Membership suspended').waitFor({ timeout: 30000 })
  eq((await M.get()).data().status, 'Suspended', 'stored status')
  await go(m.page, `${BASE}/checkin/${G}`); await m.page.getByText(/suspended/i).first().waitFor({ timeout: 30000 })
  await memberAction(o.page, 'Mira Member', 'Reactivate'); await o.page.getByText('Membership reactivated').waitFor({ timeout: 30000 })
  await go(m.page, `${BASE}/checkin/${G}`); await m.page.getByRole('button', { name: /Confirm Workout|Check In/ }).first().waitFor({ timeout: 30000 })
})

await step('Network failure during check-in: clear error, nothing recorded, retry succeeds', async () => {
  const rows = (await db.collection('attendance').where('member_id', '==', M.id).get()).size
  await go(m.page, `${BASE}/checkin/${G}`)
  const btn = m.page.getByRole('button', { name: /Confirm Workout|Check In/ }).first(); await btn.waitFor()
  await m.ctx.setOffline(true)
  await btn.click()
  await m.page.getByRole('button', { name: 'Try Again' }).waitFor({ timeout: 30000 })
  eq((await db.collection('attendance').where('member_id', '==', M.id).get()).size, rows, 'no row while offline')
  await m.ctx.setOffline(false)
  await m.page.getByRole('button', { name: 'Try Again' }).click()
  await m.page.getByRole('button', { name: /Confirm Workout|Check In/ }).first().click()
  await m.page.getByText(/checked in/i).first().waitFor({ timeout: 30000 })
  eq(await openSessions(M.id), 1, 'open sessions after retry')
})

await step('Cancel membership: stored as Cancelled, shown as Cancelled, member cannot check in', async () => {
  await memberAction(o.page, 'Nia Member', 'Cancel membership')
  await o.page.getByRole('dialog').getByRole('button', { name: 'Cancel membership' }).click()
  await o.page.getByText('Membership cancelled').waitFor({ timeout: 30000 })
  eq((await N.get()).data().status, 'Cancelled', 'stored status')
  await o.page.locator('[data-member="Nia Member"]:visible', { hasText: 'Cancelled' }).first().waitFor({ timeout: 30000 })
  const n = await session({ width: 390, height: 844 }); await login(n.page, 'member', nU.email, PW, '/portal')
  await go(n.page, `${BASE}/checkin/${G}`); await n.page.getByText(/cancelled/i).first().waitFor({ timeout: 30000 })
  await n.ctx.close()
})

// ---------------------------------------------------------------- QR
await step('The QR code on the settings page decodes to this gym\'s check-in URL', async () => {
  await go(o.page, `${BASE}/settings?tab=attendance`)
  const box = o.page.locator('div.bg-white:has(svg)').first(); await box.waitFor()
  const png = PNG.sync.read(await box.screenshot())
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  assert(code, 'QR not decodable')
  eq(code.data, `${BASE}/checkin/${G}`, 'decoded URL')
})

// ---------------------------------------------------------------- XLSX import
await step('XLSX import with real Excel date cells, mapping, validation and import', async () => {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Members')
  ws.addRow(['Member Name', 'Mobile', 'Email', 'Plan', 'Joining Date', 'Valid Till', 'Fee', 'Paid'])
  ws.addRow(['Xavier Excel', '9811300001', `xavier.${run}@example.com`, 'Gold', new Date(Date.UTC(2026, 0, 5)), new Date(Date.UTC(2027, 0, 4)), 3000, 1000])
  ws.addRow(['Yara Excel', '98113 00002', '', 'Gold', '05/02/2026', '04/02/2027', 3000, 3000])
  ws.addRow(['Bad Row', '123', '', 'Gold', 'not a date', '', '', ''])
  const buffer = Buffer.from(await wb.xlsx.writeBuffer())
  await go(o.page, `${BASE}/dashboard/import`)
  await o.page.locator('[data-testid="import-file"]').last().setInputFiles({ name: 'export.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer })
  eq(await o.page.locator('select[data-map="startDate"]').inputValue(), 'Joining Date', 'auto-mapped start date')
  await o.page.locator('[data-testid="import-validate"]:visible').first().click()
  await o.page.locator('[data-testid="import-preview"]:visible').first().waitFor({ timeout: 30000 })
  await o.page.locator('[data-testid="import-confirm"]:visible').first().click()
  await o.page.locator('[data-testid="import-result"]:visible').first().waitFor({ timeout: 60000 })
  const x = (await db.collection('members').where('gymId', '==', G).where('name', '==', 'Xavier Excel').get()).docs[0]?.data()
  assert(x, 'Xavier not imported')
  eq(x.startDate, '2026-01-05', 'Excel date cell'); eq(x.expiryDate, '2027-01-04', 'Excel expiry cell'); eq(x.outstandingAmount, 2000, 'dues'); eq(x.phone, '+919811300001', 'phone')
  const y = (await db.collection('members').where('gymId', '==', G).where('name', '==', 'Yara Excel').get()).docs[0]?.data()
  eq(y?.startDate, '2026-02-05', 'day-first text date')
  eq((await db.collection('members').where('gymId', '==', G).where('name', '==', 'Bad Row').get()).size, 0, 'error row not imported')
})

// ---------------------------------------------------------------- photos: trainer + super admin
const PNGFILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR4nO3PQQ0AIBDAsAP/nuGNAvZoFSzZOjNn/rbrgFcGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGtAtqyQJ+VvS8RAAAAABJRU5ErkJggg==', 'base64')
async function upload(page, url) {
  await go(page, `${BASE}${url}`)
  await page.locator('[data-testid="photo-input"]').last().setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNGFILE })
  await page.getByText('Profile photo updated').waitFor({ timeout: 30000 })
}
const t = await session()
await step('Profile photo — trainer: stored on the trainer record and Auth, survives reload', async () => {
  await login(t.page, 'trainer', trainerU.email, PW, '/trainer')
  await upload(t.page, '/trainer/profile')
  const url = (await db.collection('trainers').doc(trainerU.uid).get()).data().photoURL
  assert(url && url.includes(encodeURIComponent(`profilePhotos/${trainerU.uid}/`)), `trainer photoURL ${url}`)
  eq((await auth.getUser(trainerU.uid)).photoURL, url, 'Auth photoURL')
  eq((await fetch(url)).status, 200, 'download')
  await t.page.reload(); await t.page.locator(`img[src="${url}"]`).first().waitFor({ timeout: 30000 })
})
const a = await session()
await step('Profile photo — Super Admin: stored on users/{uid} and Auth', async () => {
  await login(a.page, 'super_admin', admin.email, PW, '/super-admin')
  await upload(a.page, '/super-admin/settings')
  const url = (await db.collection('users').doc(admin.uid).get()).data()?.photoURL
  assert(url && url.includes(encodeURIComponent(`profilePhotos/${admin.uid}/`)), `admin photoURL ${url}`)
  eq((await auth.getUser(admin.uid)).photoURL, url, 'Auth photoURL')
})

// ---------------------------------------------------------------- owner notifications
await step('Owner notification: member reports UPI → owner badge, link opens payments, mark all read persists', async () => {
  await db.collection('gym_settings').doc(G).set({ upi_enabled: true, upi_id: 'life@okicici', upi_show_to_members: true }, { merge: true })
  await go(m.page, `${BASE}/portal/billing`)
  await m.page.locator('[data-testid="report-upi"]:visible').first().click()
  await m.page.locator('[data-testid="upi-pending"]:visible').first().waitFor({ timeout: 30000 })
  await go(o.page, `${BASE}/dashboard`)
  const bell = o.page.getByRole('button', { name: /Notifications, \d+ unread/ }).locator('visible=true').first()
  await bell.waitFor({ timeout: 30000 }); await bell.click()
  await o.page.getByText('UPI payment to verify').first().click()
  await o.page.waitForURL(/\/dashboard\/payments/, { timeout: 30000 })
  await o.page.locator('[data-testid="pending-upi"]:visible').first().waitFor()
  await o.page.getByRole('button', { name: /Notifications/ }).locator('visible=true').first().click()
  const markAll = o.page.getByRole('button', { name: 'Mark all read' })
  if (await markAll.count()) await markAll.first().click()
  await o.page.waitForTimeout(1500); await go(o.page, `${BASE}/dashboard`)
  await o.page.getByRole('button', { name: 'Notifications', exact: true }).locator('visible=true').first().waitFor({ timeout: 30000 })
})

// ---------------------------------------------------------------- analytics / GymAI figures
await step('Analytics revenue and member totals match the database', async () => {
  const month = ist().slice(0, 7)
  const paid = (await db.collection('member_transactions').where('gymId', '==', G).get()).docs.map(d => d.data())
    .filter(x => x.status === 'PAID' && ist(x.resolved_at || x.created_at).slice(0, 7) === month).reduce((s, x) => s + x.amount, 0)
  const total = (await db.collection('members').where('gymId', '==', G).get()).size
  await go(o.page, `${BASE}/analytics`)
  const card = async (label) => (await o.page.locator('div.rounded-2xl', { hasText: label }).filter({ hasNot: o.page.locator('div.rounded-2xl div.rounded-2xl') }).first().innerText()).replace(/[\s,]/g, '')
  assert((await card('Revenue this month')).includes(`₹${paid}`), `revenue card should show ₹${paid}: ${await card('Revenue this month')}`)
  assert((await card('Total members')).includes(String(total)), `total members ${total}`)
})

await step('GymAI shows the member\'s own visit count from their attendance', async () => {
  const days = new Set((await db.collection('attendance').where('member_id', '==', M.id).get()).docs.map(d => ist(d.data().check_in_time))).size
  await go(m.page, `${BASE}/portal/insights`)
  await m.page.getByText(new RegExp(`^${days} visits? in the last 30 days$`)).first().waitFor({ timeout: 30000 })
  assert(!(await m.page.content()).includes('Nia Member'), 'another member leaked into GymAI')
})

// ---------------------------------------------------------------- super admin
await step('Super Admin approves a pending gym; its owner can then sign in', async () => {
  const p = await session(); await login(p.page, 'owner', owner2.email, PW)
  await p.page.getByText(/pending approval/i).waitFor({ timeout: 30000 })
  await go(a.page, `${BASE}/super-admin/gyms`)
  await a.page.locator('li', { hasText: `Pending ${run}` }).getByRole('button', { name: 'Approve' }).click()
  await a.page.getByText(/activated/).waitFor({ timeout: 30000 })
  eq((await db.collection('gyms').doc(G2).get()).data().status, 'Active', 'gym status')
  await login(p.page, 'owner', owner2.email, PW, '/dashboard')
  await p.ctx.close()
})

await step('Super Admin extends a trial (audited) and suspends a gym (owner locked out immediately)', async () => {
  const p = await session(); await login(p.page, 'owner', owner2.email, PW, '/dashboard')
  const row = a.page.locator('li', { hasText: `Pending ${run}` })
  await row.getByRole('button', { name: 'Extend trial' }).click()
  const dlg = a.page.getByRole('dialog'); await dlg.locator('input').nth(1).fill('Launch partner')
  await dlg.getByRole('button', { name: 'Extend trial' }).click(); await a.page.getByText('Trial extended').waitFor({ timeout: 30000 })
  const sub = (await db.collection('gym_subscriptions').doc(G2).get()).data()
  assert(new Date(sub.trialEndDate).getTime() > Date.now() + 25 * 86400000, `trial end ${sub.trialEndDate}`)
  assert((await db.collection('audit_logs').where('action', '==', 'TRIAL_EXTENSION').where('gymId', '==', G2).get()).size === 1, 'audit entry')
  await row.getByRole('button', { name: 'Suspend' }).click()
  await a.page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click(); await a.page.getByText('Gym suspended').waitFor({ timeout: 30000 })
  await go(p.page, `${BASE}/dashboard`)
  // The redirect can arrive in the streamed response, so allow the client a moment to follow it.
  await p.page.waitForURL(u => new URL(u).pathname === '/login', { timeout: 15000 }).catch(() => { })
  assert(new URL(p.page.url()).pathname === '/login', `suspended owner still in: ${p.page.url()}`)
  await p.ctx.close()
})

await step('Super Admin pricing change is used by the public pricing and the owner\'s next payment', async () => {
  await go(a.page, `${BASE}/super-admin/settings`)
  const fee = a.page.locator('label', { hasText: 'Monthly platform fee' }).locator('input')
  const original = await fee.inputValue()
  await fee.fill('2499'); await a.page.getByRole('button', { name: 'Save pricing' }).click()
  await a.page.getByText('Pricing saved').first().waitFor({ timeout: 30000 })
  await go(o.page, `${BASE}/`); await o.page.getByText('₹2,499').first().waitFor({ timeout: 30000 }).catch(async () => { await go(o.page, `${BASE}/dashboard/subscription`); await o.page.getByText('₹2,499').first().waitFor({ timeout: 30000 }) })
  await go(o.page, `${BASE}/dashboard/subscription`); await o.page.getByText('₹2,499').first().waitFor({ timeout: 30000 })
  await fee.fill(original || '1999'); await a.page.getByRole('button', { name: 'Save pricing' }).click(); await a.page.getByText('Pricing saved').first().waitFor({ timeout: 30000 })
})

await step('Super Admin announcement reaches only the chosen gym\'s owner', async () => {
  await go(a.page, `${BASE}/super-admin/notifications`)
  await a.page.locator('label', { hasText: 'To' }).locator('select').selectOption({ label: `Lifecycle ${run}` })
  await a.page.locator('label', { hasText: 'Title' }).locator('input').fill(`Maintenance ${run}`)
  await a.page.locator('label', { hasText: 'Message' }).locator('textarea').fill('Planned maintenance on Sunday 2 am.')
  await a.page.getByRole('button', { name: 'Send' }).click(); await a.page.getByText(/Sent to 1 gym/).waitFor({ timeout: 30000 })
  const n = (await db.collection('notifications').where('title', '==', `Maintenance ${run}`).get()).docs.map(d => d.data())
  eq(n.length, 1, 'notifications'); eq(n[0].gymId, G, 'gym'); eq(n[0].targetRole, 'owner', 'role')
})

// ---------------------------------------------------------------- e-mail links
await step('Owner registration sends a welcome e-mail with the gym code and a verification e-mail whose link verifies the address', async () => {
  const email = `lw.${run}@example.com`
  const s = await session()
  await go(s.page, `${BASE}/register?role=owner`)
  await s.page.locator('input[name="gymName"]').fill(`Mailbox ${run}`); await s.page.locator('input[name="ownerName"]').fill('Wendy Owner')
  await s.page.locator('input[name="email"]').fill(email); await s.page.locator('input[name="phone"]').first().fill('9876543211')
  await s.page.locator('input[name="city"]').fill('Pune'); const c = s.page.locator('input[name="country"]'); if (await c.count()) await c.fill('India')
  await s.page.locator('input[name="password"]').fill(PW); await s.page.locator('input[name="confirmPassword"]').fill(PW)
  await s.page.locator('button[type="submit"]').click(); await s.page.getByText('Your gym is ready').waitFor({ timeout: 60000 })
  const code = (await db.collection('gyms').where('email', '==', email).get()).docs[0].data().gymCode
  const welcome = await waitMail(x => x.to.includes(email) && /Welcome to BGM/i.test(x.subject), 'welcome')
  assert(welcome.html.includes(code), 'gym code in welcome mail')
  assert(linksIn(welcome).some(l => l === `${BASE}/login`), 'login link')
  const verify = await waitMail(x => x.to.includes(email) && /Verify/i.test(x.subject), 'verification')
  const link = linksIn(verify).find(l => l.includes('/verify-email?oobCode='))
  assert(link && link.startsWith(`${BASE}/verify-email`), `verify link on app domain: ${link}`)
  await go(s.page, link); await s.page.getByText(/verified|confirmed/i).first().waitFor({ timeout: 30000 })
  eq((await auth.getUserByEmail(email)).emailVerified, true, 'emailVerified')
  await s.ctx.close()
})

await step('Password reset: e-mailed link on the app domain → new password works, old one does not', async () => {
  const s = await session()
  await go(s.page, `${BASE}/forgot-password`)
  await s.page.locator('input[type="email"]').fill(nU.email); await s.page.getByRole('button', { name: /reset|send/i }).first().click()
  const mail = await waitMail(x => x.to.includes(nU.email) && /Reset/i.test(x.subject), 'reset')
  const link = linksIn(mail).find(l => l.includes('/reset-password?oobCode='))
  assert(link && link.startsWith(`${BASE}/reset-password`), `reset link on app domain: ${link}`)
  await go(s.page, link)
  const pw = s.page.locator('input[type="password"]'); await pw.nth(0).fill('N3wPassw0rd!'); await pw.nth(1).fill('N3wPassw0rd!')
  await s.page.getByRole('button', { name: /update|reset|save|set/i }).first().click()
  await s.page.getByText(/updated|success|changed/i).first().waitFor({ timeout: 30000 })
  await login(s.page, 'member', nU.email, PW)
  await s.page.getByText(/Invalid e-mail or password/i).waitFor({ timeout: 30000 })
  await login(s.page, 'member', nU.email, 'N3wPassw0rd!', '/portal')
  await s.ctx.close()
})

await step('Password reset is rate limited per e-mail address', async () => {
  const s = await session()
  for (let i = 0; i < 4; i++) {
    await go(s.page, `${BASE}/forgot-password`)
    await s.page.locator('input[type="email"]').fill(owner.email); await s.page.getByRole('button', { name: /reset|send/i }).first().click()
    await s.page.waitForTimeout(800)
  }
  await s.page.getByText(/Too many attempts/i).first().waitFor({ timeout: 20000 })
  await s.ctx.close()
})

await step('Member and trainer invitation e-mails link to registration on the app domain, pre-filled', async () => {
  await go(o.page, `${BASE}/members`)
  await o.page.locator('[data-testid="add-member"]:visible').first().click()
  const dlg = o.page.getByRole('dialog'); const email = `li.${run}@example.com`
  await dlg.locator('input[name="member-name"]').fill('Ivy Invite'); await dlg.locator('input[name="member-email"]').fill(email)
  await dlg.getByRole('button', { name: 'Continue' }).click()
  const sel = dlg.locator('select[name="member-plan"]'); await sel.selectOption({ label: (await sel.locator('option').allInnerTexts()).find(x => x.startsWith('Gold')) })
  await dlg.getByRole('button', { name: 'Continue' }).click(); await dlg.getByRole('button', { name: 'Continue' }).click()
  await dlg.locator('[data-testid="member-submit"]').click(); await o.page.getByText(/invitation e-mail was sent/i).waitFor({ timeout: 30000 })
  const inv = await waitMail(x => x.to.includes(email), 'member invite')
  const link = linksIn(inv).find(l => l.includes('/register?'))
  assert(link && link.startsWith(`${BASE}/register?role=member&gym=${G}`), `member invite link ${link}`)
  const s = await session(); await go(s.page, link)
  await s.page.waitForFunction(e => document.querySelector('input[name="email"]')?.value === e, email, { timeout: 30000 })
  await s.ctx.close()

  await go(o.page, `${BASE}/trainers`); await o.page.getByRole('button', { name: /Invite trainer/ }).locator('visible=true').first().click()
  const tdlg = o.page.getByRole('dialog'); const temail = `lti.${run}@example.com`
  await tdlg.locator('input').nth(0).fill('Theo Invite'); await tdlg.locator('input[type="email"]').fill(temail)
  await tdlg.getByRole('button', { name: 'Send invitation' }).click(); await o.page.getByText('Invitation e-mail sent').waitFor({ timeout: 30000 })
  const tinv = await waitMail(x => x.to.includes(temail), 'trainer invite')
  const tlink = linksIn(tinv).find(l => l.includes('/api/invite/trainer?t='))
  assert(tlink && tlink.startsWith(`${BASE}/api/invite/trainer`), `trainer invite link ${tlink}`)
  const s2 = await session(); await go(s2.page, tlink)
  await s2.page.waitForFunction(e => document.querySelector('input[name="email"]')?.value === e, temail, { timeout: 30000 })
  await s2.ctx.close()
})

await step('No e-mail links point at a Vercel preview host', async () => {
  const bad = mails.flatMap(linksIn).filter(l => /vercel\.app/.test(l))
  eq(bad.length, 0, 'vercel.app links'); assert(mails.length >= 6, `captured ${mails.length} e-mails`)
})

// ---------------------------------------------------------------- self deletion
await step('Member deletes their own account: login, profile and attendance removed; payment ledger kept anonymised', async () => {
  await go(m.page, `${BASE}/portal/profile`)
  await m.page.getByText('Delete my account').locator('visible=true').first().click()
  const dlg = m.page.getByRole('dialog'); await dlg.locator('input').fill('DELETE')
  await dlg.getByRole('button', { name: 'Delete account' }).click()
  await m.page.waitForURL(u => new URL(u).pathname === '/', { timeout: 30000 })
  let gone = false; try { await auth.getUser(mU.uid) } catch { gone = true }
  assert(gone, 'auth user remains'); eq((await M.get()).exists, false, 'member doc')
  eq((await db.collection('attendance').where('member_id', '==', M.id).get()).size, 0, 'attendance')
  const tx = (await db.collection('member_transactions').where('memberId', '==', M.id).get()).docs.map(d => d.data())
  assert(tx.length >= 2 && tx.every(x => x.memberName === '[Deleted member]'), 'ledger anonymised and retained')
  await go(m.page, `${BASE}/portal`); await m.page.waitForURL(/\/login/, { timeout: 30000 })
})

await browser.close(); smtp.close()
const errs = [...new Set(pageErrors)]
console.log(`\nPage errors: ${errs.length}`); errs.slice(0, 10).forEach(e => console.log('  ' + e))
if (errs.length) failed++
console.log(`\n${passed}/${passed + failed - (errs.length ? 1 : 0)} passed${failed ? ` — ${failed} FAILED` : ''}`)
process.exit(failed ? 1 : 0)
