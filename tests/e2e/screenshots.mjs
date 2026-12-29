// Visual review: seeds the same demo gym as responsive.mjs and saves screenshots
// of key screens for every portal, in dark and light themes, at phone and desktop
// widths. Output folder: SHOTS_DIR (default ./screenshots). Not a pass/fail test.
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
const { chromium } = createRequire(import.meta.url)('playwright')

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Emulator env not set.'); process.exit(2) }
const BASE = process.env.APP_URL || 'http://localhost:3100'
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID })
const db = getFirestore(); const auth = getAuth()
// Start every run with clean rate-limit windows (all test traffic comes from 127.0.0.1).
await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const run = Date.now().toString(36); const gymId = `GYM-RSP-${run.slice(-4).toUpperCase()}`
const PW = 'Passw0rd!resp'
const now = new Date().toISOString()

async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u.uid }
const ownerUid = await user(`o.${run}@example.com`, 'Responsive Owner With A Long Name', { role: 'owner', gymCode: gymId })
const trainerUid = await user(`t.${run}@example.com`, 'Tara Trainer', { role: 'trainer', gymCode: gymId })
const memberUid = await user(`m.${run}@example.com`, 'Mohan Member-Longsurname', { role: 'member', gymCode: gymId })
await user(`a.${run}@example.com`, 'Admin', { role: 'super_admin' })
await db.collection('gyms').doc(gymId).set({ gymCode: gymId, gymName: 'Responsive Fitness & Strength Club', ownerName: 'Responsive Owner', ownerUid, email: `o.${run}@example.com`, status: 'Active', createdAt: now })
await db.collection('gym_settings').doc(gymId).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', upi_enabled: true, upi_id: 'responsive@okhdfcbank', buildingCapacity: 80 })
await db.collection('users').doc(ownerUid).set({ uid: ownerUid, role: 'owner', gymCode: gymId })
await db.collection('trainers').doc(trainerUid).set({ gymId, uid: trainerUid, name: 'Tara Trainer', email: `t.${run}@example.com`, status: 'Active' })
await db.collection('plans').add({ gymId, name: 'Gold Annual Unlimited', price: 12000, cycle: 'Yearly', features: ['All access'], color: '#ef4444' })
await db.collection('members').doc(memberUid).set({ gymId, authUid: memberUid, name: 'Mohan Member-Longsurname', email: `m.${run}@example.com`, phone: '+919800000001', plan: 'Gold Annual Unlimited', status: 'Active', startDate: '2026-01-01', expiryDate: '2030-01-01', paymentFee: 12000, paymentAmount: 2000, outstandingAmount: 10000, payment_status: 'Partial', trainer_id: trainerUid, trainer_name: 'Tara Trainer', noFixedSchedule: false, schedule: { Monday: ['Chest', 'Shoulders'], Wednesday: ['Legs'] }, created_at: now })
for (let i = 0; i < 12; i++) await db.collection('members').add({ gymId, name: `Member Number ${i} With Quite A Long Name`, email: `x${i}.${run}@example.com`, phone: `+9198000001${String(i).padStart(2, '0')}`, plan: 'Gold Annual Unlimited', status: i % 4 === 0 ? 'Pending' : 'Active', expiryDate: i % 3 === 0 ? '2020-01-01' : '2030-01-01', outstandingAmount: i * 500, payment_status: 'Partial', trainer_id: i % 2 ? trainerUid : null, trainer_name: i % 2 ? 'Tara Trainer' : 'Unassigned', noFixedSchedule: true, created_at: now })
await db.collection('attendance').add({ gymId, member_id: memberUid, member_name: 'Mohan Member-Longsurname', check_in_time: now, check_out_time: null, status: 'Active', actual_workout: ['Chest', 'Shoulders'], method: 'QR' })
await db.collection('member_transactions').add({ gymId, memberId: memberUid, memberName: 'Mohan Member-Longsurname', amount: 2000, method: 'UPI', status: 'PENDING_VERIFICATION', created_at: now })

const PORTALS = [
  { role: 'owner', tag: 'Full command center', email: `o.${run}@example.com`, home: '/dashboard', routes: ['/dashboard', '/members', '/trainers', '/plans', '/dashboard/payments', '/occupancy', '/attendance-logs', '/analytics', '/dashboard/import', '/equipments', '/attendance-integrations', '/branding', '/dashboard/subscription', '/settings', '/settings?tab=attendance', '/settings?tab=billing', '/help'] },
  { role: 'trainer', tag: 'Coach view', email: `t.${run}@example.com`, home: '/trainer', routes: ['/trainer', '/trainer/members', '/trainer/plans', '/trainer/progress', '/trainer/live', '/trainer/profile'] },
  { role: 'member', tag: 'Your gym, in your pocket', email: `m.${run}@example.com`, home: '/portal', routes: ['/portal', '/portal/schedule', '/portal/live', '/portal/attendance', '/portal/membership', '/portal/billing', '/portal/insights', '/portal/profile', `/checkin/${gymId}`] },
  { role: 'super_admin', tag: 'Full command center', email: `a.${run}@example.com`, home: '/super-admin', routes: ['/super-admin', '/super-admin/gyms', '/super-admin/owners', '/super-admin/subscriptions', '/super-admin/analytics', '/super-admin/notifications', '/super-admin/support', '/super-admin/audit', '/super-admin/health', '/super-admin/reconciliation', '/super-admin/settings'] },
]
const PUBLIC = ['/', '/login', '/register']
const OUT = process.env.SHOTS_DIR || 'screenshots'
const ONLY = (process.env.SHOTS_ROLES || '').split(',').filter(Boolean)
const LIMIT = Number(process.env.SHOTS_LIMIT || 0) // first N routes per portal; 0 = all
const THEMES = (process.env.SHOTS_THEMES || 'dark,light').split(',')
const SIZES = [{ tag: 'desktop', viewport: { width: 1280, height: 800 } }, { tag: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]
const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true })
const slug = (r) => (r === '/' ? 'home' : r.replace(/^\//, '').replace(/[/?=]/g, '_'))
const browser = await chromium.launch()
async function shoot(page, file) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => { })
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: process.env.SHOTS_FULL === "1" })
}
for (const theme of THEMES) for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: size.viewport, isMobile: !!size.isMobile, hasTouch: !!size.hasTouch, colorScheme: theme, deviceScaleFactor: 1 })
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t) } catch { } }, theme)
  if (!ONLY.length || ONLY.includes('public')) {
    const page = await ctx.newPage(); page.setDefaultNavigationTimeout(90000)
    for (const r of PUBLIC) { await page.goto(BASE + r); await shoot(page, `${theme}-${size.tag}-public-${slug(r)}`) }
    await page.close()
  }
  await ctx.close()
  for (const p of PORTALS) {
    if (ONLY.length && !ONLY.includes(p.role)) continue
    const c = await browser.newContext({ viewport: size.viewport, isMobile: !!size.isMobile, hasTouch: !!size.hasTouch, colorScheme: theme, deviceScaleFactor: 1 })
    await c.addInitScript((t) => { try { localStorage.setItem('theme', t) } catch { } }, theme)
    const page = await c.newPage(); page.setDefaultNavigationTimeout(90000)
    await page.goto(`${BASE}/login`); await page.getByRole('button', { name: new RegExp(p.tag) }).click()
    await page.locator('input[type="email"]').fill(p.email); await page.locator('input[type="password"]').fill(PW); await page.getByRole('button', { name: /^Sign in/ }).click()
    await page.waitForURL(u => new URL(u).pathname.startsWith(p.home), { timeout: 90000 })
    for (const r of (LIMIT ? p.routes.slice(0, LIMIT) : p.routes)) { await page.goto(BASE + r); await shoot(page, `${theme}-${size.tag}-${p.role}-${slug(r)}`) }
    await c.close()
  }
}
await browser.close()
console.log(`Screenshots saved to ${OUT}`)
