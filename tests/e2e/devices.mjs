// Device matrix: 20 personas, each on a different emulated device, each doing a real
// journey for one role against the Firebase emulators (see run.mjs for how to start them).
//
// Every step is checked against Firestore, and every page visited is checked for
// horizontal overflow, page errors, console errors and small touch targets.
//
//   (set -a; . tests/e2e/emulator.env; set +a; DEVICE_SHOTS=/tmp/shots node tests/e2e/devices.mjs)
//
// Personas run one after another so the counts they check are deterministic.
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import fs from 'node:fs'
import path from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Refusing to run: emulator environment variables are not set.'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
const SHOTS = process.env.DEVICE_SHOTS || ''
const ONLY = (process.env.DEVICE_ONLY || '').split(',').filter(Boolean).map(Number)
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()
await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))

// ------------------------------------------------------------------ seed one gym
const run = Date.now().toString(36); const gymId = `GYM-DEV-${run.slice(-4).toUpperCase()}`
const PW = 'Passw0rd!device'; const now = new Date().toISOString()
const TODAY = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' })
const mail = (k) => `${k}.${run}@example.com`
async function user(key, name, claims) { const u = await auth.createUser({ email: mail(key), password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u.uid }

const ownerUid = await user('owner', 'Deepa Owner', { role: 'owner', gymCode: gymId })
await user('admin', 'Platform Admin', { role: 'super_admin' })
await db.collection('gyms').doc(gymId).set({ gymCode: gymId, gymName: 'Device Lab Fitness', ownerName: 'Deepa Owner', ownerUid, email: mail('owner'), status: 'Active', createdAt: now })
await db.collection('gym_settings').doc(gymId).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', upi_enabled: true, upi_id: 'devicelab@okhdfcbank', upi_show_to_members: true, buildingCapacity: 60 })
await db.collection('gym_subscriptions').doc(gymId).set({ gymId, status: 'Trial', trialStartDate: now, trialEndDate: new Date(Date.now() + 20 * 864e5).toISOString() })
await db.collection('users').doc(ownerUid).set({ uid: ownerUid, role: 'owner', gymCode: gymId, name: 'Deepa Owner', email: mail('owner') })
await db.collection('plans').add({ gymId, name: 'Gold', price: 3000, cycle: 'Monthly', features: [], color: '#ef4444' })
const trainers = {}
for (const [k, name] of [['tara', 'Tara Trainer'], ['tom', 'Tomás Trainer']]) {
  trainers[k] = await user(k, name, { role: 'trainer', gymCode: gymId })
  await db.collection('trainers').doc(trainers[k]).set({ gymId, uid: trainers[k], name, email: mail(k), status: 'Active', created_at: now })
}
const members = {}
async function member(key, name, extra = {}) {
  const uid = await user(key, name, { role: 'member', gymCode: gymId })
  members[key] = uid
  await db.collection('members').doc(uid).set({ gymId, authUid: uid, name, email: mail(key), phone: `+9198${String(Object.keys(members).length).padStart(8, '0')}`, plan: 'Gold', status: 'Active', startDate: '2026-01-01', expiryDate: '2030-01-01', paymentFee: 3000, paymentAmount: 3000, outstandingAmount: 0, payment_status: 'Paid', trainer_id: null, trainer_name: 'Unassigned', noFixedSchedule: false, schedule: { [TODAY]: ['Chest', 'Back'] }, created_at: now, ...extra })
  return uid
}
await member('anita', 'Anita Check-in')
await member('bala', 'Bala Upi', { outstandingAmount: 1500, paymentAmount: 1500, payment_status: 'Partial' })
await member('chen', 'Chen Photo')
await member('divya', 'दिव्या शर्मा')
await member('eshan', 'Eshan Slownet', { schedule: { [TODAY]: ['Legs'] } })
await member('farah', 'Farah Expired', { expiryDate: '2020-01-01' })
await member('gopal', 'Gopal Lowend', { noFixedSchedule: true, schedule: {} })
await member('hema', 'Hema Largetext Venkataraman-Subramaniam', { outstandingAmount: 750, paymentAmount: 2250, payment_status: 'Partial', trainer_id: trainers.tara, trainer_name: 'Tara Trainer' })
await member('irfan', 'Irfan Foldable')
await member('jaya', 'Jaya Trained', { trainer_id: trainers.tara, trainer_name: 'Tara Trainer', schedule: { Monday: ['Chest'] } })
await member('kiran', 'Kiran Pendingpay', { outstandingAmount: 2000, paymentAmount: 1000, payment_status: 'Partial' })
const kiranTx = await db.collection('member_transactions').add({ gymId, memberId: members.kiran, memberName: 'Kiran Pendingpay', amount: 2000, method: 'UPI', status: 'PENDING_VERIFICATION', created_at: now })
await db.collection('notifications').add({ gymId, targetRole: 'member', targetUid: members.divya, targetMemberId: members.divya, targetEmail: mail('divya'), title: 'स्वागत है! Welcome', message: 'Your membership is active.', url: '/portal', read: false, readBy: [], createdAt: now })
await db.collection('notifications').add({ gymId, targetRole: 'member', targetUid: members.divya, targetMemberId: members.divya, targetEmail: mail('divya'), title: 'Schedule updated', message: 'Your trainer changed Monday.', url: '/portal/schedule', read: false, readBy: [], createdAt: now })
// Someone already training, so the live views have something to show.
await db.collection('attendance').add({ gymId, member_id: members.irfan, member_name: 'Irfan Foldable', check_in_time: new Date(Date.now() - 30 * 60000).toISOString(), check_out_time: null, status: 'Active', actual_workout: ['Chest', 'Shoulders'], method: 'QR' })

// ------------------------------------------------------------------ helpers
const ROLE_TAB = { owner: 'Full command center', super_admin: 'Full command center', trainer: 'Coach view', member: 'Your gym, in your pocket' }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR4nO3PQQ0AIBDAsAP/nuGNAvZoFSzZOjNn/rbrgFcGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGNAY0BjQGtAtqyQJ+VvS8RAAAAABJRU5ErkJggg==', 'base64')
const assert = (c, m) => { if (!c) throw new Error(m) }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) }
const openSessions = async () => new Set((await db.collection('attendance').where('gymId', '==', gymId).where('check_out_time', '==', null).get()).docs.map(d => d.data().member_id)).size

const browser = await chromium.launch()
const results = []

async function persona(n, p) {
  if (ONLY.length && !ONLY.includes(n)) return
  const r = { n, ...p, device: p.device, steps: [], pages: [], errors: [] }
  results.push(r)
  const d = typeof p.device === 'string' ? devices[p.device] : p.device
  const { defaultBrowserType, ...desc } = d
  const ctx = await browser.newContext({ ...desc, ...(p.landscape ? { viewport: { width: d.viewport.height, height: d.viewport.width } } : {}), locale: p.locale || 'en-IN', timezoneId: 'Asia/Kolkata', colorScheme: p.dark ? 'dark' : 'light' })
  const page = await ctx.newPage(); page.setDefaultTimeout(45000); page.setDefaultNavigationTimeout(90000)
  page.on('pageerror', e => r.errors.push(`page error at ${new URL(page.url()).pathname}: ${e.message.slice(0, 160)}`))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|ERR_|net::|pexels/i.test(m.text())) r.errors.push(`console at ${new URL(page.url()).pathname}: ${m.text().slice(0, 160)}`) })
  if (p.largeText) await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%' }) })
  const cdp = await ctx.newCDPSession(page)
  if (p.slow) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 })
  if (p.cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu })
  let shotNo = 0
  const shot = async (label) => { if (!SHOTS) return; const dir = path.join(SHOTS, String(n).padStart(2, '0')); fs.mkdirSync(dir, { recursive: true }); await page.screenshot({ path: path.join(dir, `${String(++shotNo).padStart(2, '0')}-${label}.png`) }).catch(() => { }) }
  const check = async (label) => {
    await page.waitForTimeout(300)
    const m = await page.evaluate(() => {
      const vw = window.innerWidth
      const overflow = document.documentElement.scrollWidth - vw
      const small = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, [role=button]')].filter(el => {
        const b = el.getBoundingClientRect(); if (!b.width || !b.height) return false
        const s = getComputedStyle(el); if (s.visibility === 'hidden' || s.display === 'none' || el.closest('[aria-hidden=true]')) return false
        if (el.tagName === 'A' && el.closest('p, li') && !el.closest('nav')) return false // inline text links are exempt
        return b.width < 24 || b.height < 24
      }).slice(0, 4).map(el => `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''} "${(el.innerText || el.value || '').trim().slice(0, 20)}" ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`)
      const clipped = [...document.querySelectorAll('h1,h2,h3,button,label')].filter(el => el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === 'visible' && el.clientWidth > 0).slice(0, 3).map(el => `${el.tagName.toLowerCase()} "${el.innerText.trim().slice(0, 25)}"`)
      // Elements pushed past the right edge (even when an ancestor clips them) — a control there cannot be tapped.
      const inScroller = (el) => !!el.closest('[class*="overflow-x-auto"], [class*="overflow-x-scroll"]')
      const offscreen = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, h1, h2, h3')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.right > vw + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('[role=dialog][aria-hidden=true], .recharts-wrapper') && !inScroller(el) && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden' }).slice(0, 4).map(el => `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 25)}" right=${Math.round(el.getBoundingClientRect().right)}/${vw}`)
      return { overflow, small, clipped, offscreen, error: /Application error|Something went wrong|System Interruption|Unhandled Runtime Error/i.test(document.body.innerText) }
    })
    r.pages.push({ label, path: new URL(page.url()).pathname, ...m })
    await shot(label)
  }
  const go = async (url, label) => { await page.goto(BASE + url); await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => { }); await check(label || url) }
  const step = async (name, fn) => { const t = Date.now(); try { await fn(); r.steps.push({ name, ok: true, ms: Date.now() - t }) } catch (e) { r.steps.push({ name, ok: false, ms: Date.now() - t, error: e.message.split('\n')[0].slice(0, 220) }); await shot('FAILED') } }
  const login = async (key, role, home) => {
    await go('/login', 'login')
    await page.getByRole('button', { name: new RegExp(ROLE_TAB[role]) }).click()
    await page.locator('input[type="email"]').fill(mail(key)); await page.locator('input[type="password"]').fill(PW)
    await page.getByRole('button', { name: /^Sign in/ }).click()
    await page.waitForURL(u => new URL(u).pathname.startsWith(home), { timeout: 90000 })
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => { }); await check('home')
  }
  const vis = (sel) => page.locator(`${sel}:visible`).first()
  const t0 = Date.now()
  console.log(`\n#${n} ${p.device.name || p.device} — ${p.who}`)
  try { await p.journey({ page, ctx, cdp, step, go, login, check, shot, vis }) } catch (e) { r.steps.push({ name: 'journey aborted', ok: false, error: e.message.split('\n')[0] }) }
  r.seconds = Math.round((Date.now() - t0) / 1000)
  for (const s of r.steps) console.log(`  ${s.ok ? 'PASS' : 'FAIL'}  ${s.name}${s.ok ? '' : ` — ${s.error}`}`)
  await ctx.close()
}

async function checkIn({ page, go, vis, step }, key, expectGroups) {
  await step('scan gym QR (opens check-in page)', async () => { await go(`/checkin/${gymId}`, 'checkin'); for (const g of expectGroups) await page.getByText(g).first().waitFor() })
  await step('confirm check-in → one open session in the database', async () => {
    await page.getByRole('button', { name: /check.?in|confirm/i }).first().click()
    await page.getByText(/checked in|you.?re in|success/i).first().waitFor({ timeout: 60000 })
    const open = await db.collection('attendance').where('member_id', '==', members[key]).where('check_out_time', '==', null).get()
    eq(open.size, 1, 'open sessions')
  })
}
async function complete({ page, go, vis, step, check }, key) {
  await step('Complete Session from the portal → checkout recorded', async () => {
    await go('/portal', 'portal-active'); await vis('[data-testid="complete-session"]').click(); await vis('[data-testid="confirm-complete"]').click()
    await vis('[data-testid="session-done"]').waitFor({ timeout: 60000 }); await check('session-done')
    const rows = await db.collection('attendance').where('member_id', '==', members[key]).get()
    assert(rows.docs.every(d => d.data().check_out_time), 'session still open')
  })
}
async function browse({ go, step }, routes) { await step(`open ${routes.length} pages`, async () => { for (const r of routes) await go(r) }) }

// ------------------------------------------------------------------ the 20 personas
const PERSONAS = [
  { device: 'iPhone SE', who: 'Anita, member, smallest iPhone (320 px): QR check-in and Complete Session', journey: async (x) => { await x.login('anita', 'member', '/portal'); await checkIn(x, 'anita', ['Chest', 'Back']); await complete(x, 'anita') } },
  { device: 'iPhone 13 Mini', who: 'Bala, member with dues: pays by UPI and reports it', journey: async (x) => {
    await x.login('bala', 'member', '/portal')
    await x.step('billing shows dues ₹1,500 and the gym UPI ID', async () => { await x.go('/portal/billing', 'billing'); eq((await x.vis('[data-testid="member-due"]').innerText()).replace(/[^\d]/g, ''), '1500', 'dues'); eq(await x.vis('[data-testid="gym-upi-id"]').inputValue(), 'devicelab@okhdfcbank', 'UPI id') })
    await x.step('report UPI payment → PENDING_VERIFICATION, dues unchanged', async () => {
      await x.vis('[data-testid="report-upi"]').click(); await x.vis('[data-testid="upi-pending"]').waitFor({ timeout: 60000 }); await x.check('upi-pending')
      const tx = await db.collection('member_transactions').where('memberId', '==', members.bala).where('method', '==', 'UPI').get()
      eq(tx.size, 1, 'claims'); eq(tx.docs[0].data().status, 'PENDING_VERIFICATION', 'status')
      eq((await db.collection('members').doc(members.bala).get()).data().outstandingAmount, 1500, 'dues')
    })
  } },
  { device: 'iPhone 16 Pro Max', dark: true, who: 'Chen, member, dark mode: uploads a profile photo', journey: async (x) => {
    await x.login('chen', 'member', '/portal')
    await x.step('upload photo → stored, shown, survives reload', async () => {
      await x.go('/portal/profile', 'profile')
      await x.page.locator('[data-testid="photo-input"]').last().setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG })
      await x.page.getByText('Profile photo updated').waitFor({ timeout: 60000 })
      const doc = (await db.collection('members').doc(members.chen).get()).data(); assert(doc.photoURL?.includes('profilePhotos'), 'photoURL not saved')
      await x.page.reload(); await x.vis('img[alt$="photo"]').waitFor(); await x.check('profile-after-reload')
    })
  } },
  { device: 'iPhone 15', locale: 'hi-IN', who: 'Divya, member, Hindi phone settings and a Devanagari name: every portal page and notifications', journey: async (x) => {
    await x.login('divya', 'member', '/portal')
    await browse(x, ['/portal/schedule', '/portal/live', '/portal/attendance', '/portal/membership', '/portal/billing', '/portal/insights', '/portal/profile'])
    await x.step('notifications: badge shows 2 unread, mark all read persists', async () => {
      await x.go('/portal', 'portal')
      const bell = x.page.getByRole('button', { name: /Notifications, 2 unread/ }); await bell.waitFor({ timeout: 30000 }); await bell.click(); await x.check('notifications-open')
      await x.page.getByRole('button', { name: 'Mark all read' }).click(); await x.page.waitForTimeout(1500)
      await x.page.reload(); await x.page.getByRole('button', { name: 'Notifications', exact: true }).waitFor({ timeout: 30000 })
    })
  } },
  { device: 'Pixel 7', slow: true, who: 'Eshan, member on a slow 3G-like connection: check-in and completion', journey: async (x) => { await x.login('eshan', 'member', '/portal'); await checkIn(x, 'eshan', ['Legs']); await complete(x, 'eshan') } },
  { device: 'Galaxy S24', who: 'Farah, member whose membership expired: tries to check in', journey: async (x) => {
    await x.login('farah', 'member', '/portal')
    await x.step('check-in is refused with a clear message, nothing recorded', async () => { await x.go(`/checkin/${gymId}`, 'checkin-expired'); await x.page.getByText(/membership has expired/i).waitFor(); await x.page.getByRole('heading', { name: 'Membership expired' }).waitFor(); eq((await db.collection('attendance').where('member_id', '==', members.farah).get()).size, 0, 'rows') })
    await x.step('portal shows an expiry alert', async () => { await x.go('/portal', 'portal'); await x.vis('[data-testid="membership-alert"]').waitFor() })
  } },
  { device: 'Moto G4', cpu: 4, who: 'Gopal, member on a low-end Android (4× slower CPU), no fixed schedule: picks workouts at the door', journey: async (x) => {
    await x.login('gopal', 'member', '/portal')
    await x.step('check-in asks to choose today\'s workout; picks Back + Arms', async () => {
      await x.go(`/checkin/${gymId}`, 'checkin-choose'); await x.page.getByText(/Choose today.s workout/i).waitFor()
      await x.page.getByRole('button', { name: 'Back', exact: true }).click(); await x.page.getByRole('button', { name: 'Arms', exact: true }).click(); await x.check('picked')
      await x.page.getByRole('button', { name: 'Check In', exact: true }).click(); await x.page.getByText(/checked in|you.?re in|success/i).first().waitFor({ timeout: 60000 })
      const open = await db.collection('attendance').where('member_id', '==', members.gopal).where('check_out_time', '==', null).get()
      eq(JSON.stringify(open.docs[0]?.data().actual_workout), '["Back","Arms"]', 'workout')
    })
  } },
  { device: 'Galaxy A55', largeText: true, who: 'Hema, member using 200% text size, long name: billing, membership, schedule', journey: async (x) => {
    await x.login('hema', 'member', '/portal')
    await browse(x, ['/portal/billing', '/portal/membership', '/portal/schedule', '/portal/profile'])
    await x.step('dues of ₹750 readable at 200% text', async () => { await x.go('/portal/billing', 'billing'); eq((await x.vis('[data-testid="member-due"]').innerText()).replace(/[^\d]/g, ''), '750', 'dues') })
  } },
  { device: 'Galaxy Z Fold 7 Cover', who: 'Irfan, member on a foldable\'s narrow cover screen: signs out from the menu', journey: async (x) => {
    await x.login('irfan', 'member', '/portal')
    await x.step('menu opens and Sign out is reachable; session ends', async () => {
      await x.page.getByRole('button', { name: 'Open menu' }).locator('visible=true').first().click(); await x.page.waitForTimeout(500); await x.check('menu')
      await x.vis('[data-testid="sign-out"]').click(); await x.page.waitForURL(/\/login/)
      await x.go('/portal', 'after-logout'); await x.page.waitForURL(/\/login/)
    })
  } },
  { device: 'Galaxy Z Flip 7', who: 'Neha, new member signing up from the gym\'s join link', journey: async (x) => {
    await x.step('self-registration → Pending record, no access until approved', async () => {
      await x.go(`/register?role=member&gym=${gymId}`, 'register')
      await x.page.locator('input[name="name"]').fill('Neha Flip'); await x.page.locator('input[name="email"]').fill(mail('neha'))
      await x.page.locator('input[name="phone"]').first().fill('9811100099')
      await x.page.locator('input[name="password"]').fill(PW); await x.page.locator('input[name="confirmPassword"]').fill(PW)
      for (const sel of await x.page.locator('select[required]').all()) { if (!(await sel.inputValue())) await sel.selectOption({ index: 1 }) }
      for (const inp of await x.page.locator('input[required]').all()) { if (!(await inp.inputValue())) await inp.fill('25') }
      await x.check('register-filled'); await x.page.locator('button[type="submit"]').click()
      await x.page.getByText('Registration Complete').waitFor({ timeout: 60000 }); await x.check('registered')
      const doc = (await db.collection('members').where('email', '==', mail('neha')).get()).docs[0]; eq(doc?.data().status, 'Pending', 'status')
    })
    await x.step('check-in says waiting for approval', async () => { await x.login('neha', 'member', '/portal'); await x.go(`/checkin/${gymId}`, 'checkin-pending'); await x.page.getByText(/waiting for approval/i).waitFor(); await x.page.getByRole('heading', { name: 'Not approved yet' }).waitFor() })
  } },
  { device: 'Pixel 9 Pro XL', who: 'Deepa, owner on a large Android: adds a member through the 4-step wizard', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await x.step('add member with plan, partial payment and today\'s schedule → saved with dues', async () => {
      await x.go('/members', 'members'); await x.vis('[data-testid="add-member"]').click()
      const dlg = x.page.getByRole('dialog')
      await dlg.locator('input[name="member-name"]').fill('Omar Walkin'); await dlg.locator('input[name="member-phone"]').fill('9822200011'); await dlg.locator('input[name="member-email"]').fill(mail('omar'))
      await dlg.getByRole('button', { name: 'Continue' }).click()
      const sel = dlg.locator('select[name="member-plan"]'); await sel.selectOption({ label: (await sel.locator('option').allInnerTexts()).find(t => t.startsWith('Gold')) })
      await dlg.locator('input[name="member-paid"]').fill('500'); await x.check('wizard-payment')
      await dlg.getByRole('button', { name: 'Continue' }).click()
      await dlg.locator('[data-testid="no-fixed-schedule"]:visible').first().uncheck()
      const day = dlg.locator('div.rounded-xl', { hasText: TODAY }).last(); await day.getByRole('button', { name: 'Legs' }).click(); await x.check('wizard-schedule')
      await dlg.getByRole('button', { name: 'Continue' }).click(); await x.check('wizard-review')
      await dlg.locator('[data-testid="member-submit"]:visible').first().click(); await x.page.getByText(/Omar Walkin added/).waitFor({ timeout: 60000 })
      const d = (await db.collection('members').where('email', '==', mail('omar')).get()).docs[0]?.data()
      eq(d?.outstandingAmount, 2500, 'dues'); eq(JSON.stringify(d?.schedule[TODAY]), '["Legs"]', 'schedule')
    })
  } },
  { device: 'iPhone 14 Pro', landscape: true, who: 'Deepa, owner, phone turned sideways: Live Traffic', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await x.step('occupancy equals unique members inside; demand counted per muscle group', async () => {
      await x.go('/occupancy', 'live-traffic'); const expected = await openSessions()
      eq(await x.vis('[data-testid="inside-count"]').innerText(), String(expected), 'occupancy')
      const chest = await db.collection('attendance').where('gymId', '==', gymId).where('check_out_time', '==', null).get()
      const want = chest.docs.filter(d => (d.data().actual_workout || []).includes('Chest')).length
      eq(await x.page.locator('[data-zone="Chest"] [data-testid="zone-count"]').innerText(), String(want), 'chest demand')
    })
  } },
  { device: 'iPad Mini', who: 'Deepa, owner on a small tablet: confirms Kiran\'s UPI payment', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await x.step('confirm pending UPI → PAID, dues cleared, member notified', async () => {
      await x.go('/dashboard/payments', 'payments')
      await x.page.locator('[data-testid="pending-upi"]:visible li', { hasText: 'Kiran' }).first().getByRole('button', { name: 'Confirm received' }).click()
      await x.page.getByText(/confirmed/).first().waitFor({ timeout: 60000 }); await x.check('confirmed')
      eq((await kiranTx.get()).data().status, 'PAID', 'tx'); eq((await db.collection('members').doc(members.kiran).get()).data().outstandingAmount, 0, 'dues')
    })
  } },
  { device: 'iPad Pro 11', who: 'Deepa, owner on a large tablet: reviews and approves Neha\'s sign-up', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await x.step('approve Pending member with a plan → Active with dues', async () => {
      await x.go('/members', 'members')
      await x.page.locator('[data-member="Neha Flip"]:visible button').first().click()
      const dlg = x.page.getByRole('dialog'); const sel = dlg.locator('select[name="member-plan"]'); await sel.selectOption({ label: (await sel.locator('option').allInnerTexts()).find(t => t.startsWith('Gold')) })
      await dlg.getByRole('button', { name: 'Continue' }).click(); await dlg.getByRole('button', { name: 'Continue' }).click(); await x.check('approve-review')
      await dlg.locator('[data-testid="member-submit"]:visible').first().click(); await x.page.getByText('Neha Flip approved').waitFor({ timeout: 60000 })
      eq((await db.collection('members').where('email', '==', mail('neha')).get()).docs[0].data().status, 'Active', 'status')
    })
  } },
  { device: 'Galaxy Tab S9', who: 'Deepa, owner on an Android tablet: creates a plan and imports members from CSV', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await x.step('create plan Platinum ₹5,000', async () => {
      await x.go('/plans', 'plans'); await x.page.getByRole('button', { name: /New plan/ }).click()
      const dlg = x.page.getByRole('dialog'); await dlg.locator('input').nth(0).fill('Platinum'); await dlg.locator('input[type="number"]').fill('5000')
      await dlg.getByRole('button', { name: 'Save plan' }).click(); await x.page.getByText('Plan created').waitFor()
      eq((await db.collection('plans').where('gymId', '==', gymId).where('name', '==', 'Platinum').get()).size, 1, 'plans')
    })
    await x.step('CSV import: preview, confirm, 2 members created with a batch id', async () => {
      await x.go('/dashboard/import', 'import')
      const csv = `Name,Phone,Email,Plan,Start Date,End Date,Fee,Paid\nRekha Imported,9833300001,${mail('rekha')},Gold,2026-01-01,2027-01-01,3000,3000\nSuresh Imported,9833300002,${mail('suresh')},Gold,2026-02-01,2027-02-01,3000,1000\n`
      await x.page.locator('input[type="file"]').first().setInputFiles({ name: 'old-system.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
      for (let i = 0; i < 4; i++) { const b = x.page.getByRole('button', { name: /^(Continue|Next|Preview|Validate)/ }).locator('visible=true').first(); if (await b.count() && await b.isEnabled()) { await b.click(); await x.page.waitForTimeout(800) } }
      await x.check('import-preview')
      eq((await db.collection('members').where('email', '==', mail('rekha')).get()).size, 0, 'nothing before confirm')
      await x.page.getByRole('button', { name: /Import \d+|Confirm/ }).locator('visible=true').first().click()
      await x.page.getByText(/imported/i).first().waitFor({ timeout: 60000 }); await x.check('import-report')
      const rows = await db.collection('members').where('gymId', '==', gymId).where('importBatchId', '!=', null).get()
      eq(rows.size, 2, 'imported members')
    })
  } },
  { device: 'Nexus 5', who: 'Vikram, new gym owner on an old Android: registers a gym, loses signal at the submit, retries', journey: async (x) => {
    await x.step('registration with the network off shows an error, not a crash; retry succeeds', async () => {
      await x.go('/register?role=owner', 'register')
      const f = { gymName: `Vikram Strength ${run}`, ownerName: 'Vikram Rao', email: mail('vikram'), city: 'Nagpur', password: PW, confirmPassword: PW }
      for (const [k, v] of Object.entries(f)) await x.page.locator(`input[name="${k}"]`).fill(v)
      await x.page.locator('input[name="phone"]').first().fill('9844400011')
      const country = x.page.locator('input[name="country"]'); if (await country.count()) await country.fill('India')
      await x.ctx.setOffline(true); await x.page.locator('button[type="submit"]').click(); await x.page.waitForTimeout(4000); await x.check('offline-submit')
      const txt = await x.page.locator('body').innerText()
      assert(!/Your gym is ready/.test(txt), 'claimed success while offline')
      assert(/check your internet connection/i.test(txt) && !/Failed to fetch/.test(txt), 'offline error should be in plain language')
      await x.ctx.setOffline(false); await x.page.waitForTimeout(1000)
      const submit = x.page.locator('button[type="submit"]'); if (await submit.count() && await submit.isEnabled()) await submit.click()
      await x.page.getByText('Your gym is ready').waitFor({ timeout: 60000 }); await x.check('registered')
      eq((await db.collection('gyms').where('email', '==', mail('vikram')).get()).size, 1, 'exactly one gym')
    })
  } },
  { device: 'Pixel 8a', who: 'Tara, trainer: sees her members and changes Jaya\'s Monday workout', journey: async (x) => {
    await x.login('tara', 'trainer', '/trainer')
    await x.step('assigned members only, no money fields', async () => {
      await x.go('/trainer/members', 'members'); const html = await x.page.content()
      assert(html.includes('Jaya Trained') && html.includes('Hema'), 'assigned members missing'); assert(!html.includes('Anita Check-in'), 'unassigned member visible')
      assert(!/outstandingAmount|paymentFee/.test(html), 'financial data sent to trainer')
    })
    await x.step('edit Jaya\'s Monday to Back + Arms → saved on the member', async () => {
      await x.go('/trainer/plans', 'plans')
      await x.page.locator('div', { hasText: 'Jaya Trained' }).getByRole('button', { name: 'Edit' }).last().click()
      const dlg = x.page.getByRole('dialog'); const mon = dlg.locator('div.rounded-xl', { hasText: 'Monday' }).last()
      await mon.getByRole('button', { name: 'Chest' }).click(); await mon.getByRole('button', { name: 'Back' }).click(); await mon.getByRole('button', { name: 'Arms' }).click(); await x.check('schedule-edit')
      await dlg.getByRole('button', { name: 'Save schedule' }).click(); await x.page.getByText(/Schedule saved/).waitFor()
      eq(JSON.stringify((await db.collection('members').doc(members.jaya).get()).data().schedule.Monday), '["Back","Arms"]', 'Monday')
    })
  } },
  { device: 'iPhone 12', who: 'Tomás, trainer with no members yet: dashboard, live gym, profile', journey: async (x) => {
    await x.login('tom', 'trainer', '/trainer')
    await browse(x, ['/trainer/members', '/trainer/plans', '/trainer/progress', '/trainer/live', '/trainer/profile'])
    await x.step('empty state shown instead of an error', async () => { await x.go('/trainer', 'dashboard'); await x.page.getByText(/No members assigned yet/).waitFor() })
    await x.step('kept out of owner pages', async () => { await x.page.goto(BASE + '/members'); await x.page.waitForURL(u => new URL(u).pathname.startsWith('/trainer')) })
  } },
  { device: 'Desktop Safari', who: 'Platform admin on a Mac laptop: gyms, owners, system health', journey: async (x) => {
    await x.login('admin', 'super_admin', '/super-admin')
    await browse(x, ['/super-admin/gyms', '/super-admin/owners', '/super-admin/subscriptions', '/super-admin/health', '/super-admin/audit'])
    await x.step('the device-lab gym is listed', async () => { await x.go('/super-admin/gyms', 'gyms'); await x.page.getByText('Device Lab Fitness').first().waitFor() })
  } },
  { device: 'Desktop Chrome', who: 'Deepa, owner at the front-desk PC: analytics, logs, then regenerates the QR code', journey: async (x) => {
    await x.login('owner', 'owner', '/dashboard')
    await browse(x, ['/analytics', '/attendance-logs', '/members', '/settings?tab=attendance'])
    await x.step('regenerate QR (typed confirmation) → old code refused at the door', async () => {
      await x.go('/settings?tab=attendance', 'qr')
      await x.page.getByRole('button', { name: 'Regenerate QR' }).click(); await x.page.getByRole('dialog').locator('input').fill('RESET')
      await x.vis('[data-testid="confirm-regenerate"]').click(); await x.page.getByText(/New QR code generated/).waitFor(); await x.check('qr-new')
      const fresh = (await db.collection('gyms').doc(gymId).get()).data().gymCode; assert(fresh !== gymId, 'code unchanged')
      await x.ctx.clearCookies(); await x.login('anita', 'member', '/portal'); await x.go(`/checkin/${gymId}`, 'old-code'); await x.page.getByText(/no longer valid/i).waitFor()
    })
  } },
]
for (const [i, p] of PERSONAS.entries()) await persona(i + 1, p)
await browser.close()

const out = process.env.DEVICE_RESULTS || 'device-results.json'
fs.writeFileSync(out, JSON.stringify(results.map(({ journey, ...r }) => r), null, 1))
const failedSteps = results.flatMap(r => r.steps.filter(s => !s.ok).map(s => `#${r.n} ${s.name}`))
const layout = results.flatMap(r => r.pages.filter(p => p.overflow > 1 || p.error || p.offscreen?.length).map(p => `#${r.n} ${p.path} ${p.offscreen?.join('; ') || ''}`))
for (const l of layout) console.log('LAYOUT', l)
console.log(`\n${results.length} personas, ${results.reduce((a, r) => a + r.steps.length, 0)} steps, ${failedSteps.length} failed; ${results.reduce((a, r) => a + r.pages.length, 0)} page checks, ${layout.length} with overflow, off-screen controls or error screens; ${results.reduce((a, r) => a + r.errors.length, 0)} page/console errors`)
process.exit(failedSteps.length || layout.length ? 1 : 0)
