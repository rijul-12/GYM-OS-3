// BGM Progress (emulators + running app, see run.mjs). Logging, personal
// bests, edits/deletes, units, privacy between members, trainer consent,
// owner exclusion, the admin library, the feature flag and phone layout.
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
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 4).join('\n      ')}`) }
}
const assert = (c, m) => { if (!c) throw new Error(m) }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
await db.collection('exercise_overrides').doc('chest.pec-deck-fly').delete()
const flagsRef = db.collection('platform_settings').doc('feature_flags')
if ((await flagsRef.get()).exists) { await flagsRef.delete(); await sleep(31000) }
const run = Date.now().toString(36); const PW = 'Passw0rd!prog'; const now = new Date().toISOString()
const ist = (n = 0) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
const G = `GYM-PRG-${run.slice(-4).toUpperCase()}`
const owner = await user(`po.${run}@example.com`, 'Prog Owner', { role: 'owner', gymCode: G })
await db.collection('gyms').doc(G).set({ gymCode: G, gymName: `Progress Gym ${run}`, ownerUid: owner.uid, email: owner.email, status: 'Active', createdAt: now })
await db.collection('gym_settings').doc(G).set({ onboarded: true, timezone: 'Asia/Kolkata' })
await db.collection('gym_subscriptions').doc(G).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
await db.collection('users').doc(owner.uid).set({ uid: owner.uid, role: 'owner', gymCode: G })
const tUser = await user(`pt.${run}@example.com`, 'Tara Trainer', { role: 'trainer', gymCode: G })
const trainerRef = db.collection('trainers').doc()
await trainerRef.set({ gymId: G, name: 'Tara Trainer', email: tUser.email, status: 'Active', uid: tUser.uid, created_at: now })
async function member(name, email, extra = {}) {
  const u = await user(email, name, { role: 'member', gymCode: G })
  await db.collection('members').doc(u.uid).set({ gymId: G, authUid: u.uid, name, email, plan: 'Gold', status: 'Active', startDate: ist(-30), expiryDate: ist(60), paymentFee: 3000, paymentAmount: 3000, outstandingAmount: 0, noFixedSchedule: true, created_at: now, ...extra })
  return u
}
const ravi = await member('Ravi Lifter', `pr.${run}@example.com`, { trainer_id: trainerRef.id, trainer_name: 'Tara Trainer', trainer_status: 'Active' })
const sana = await member('Sana Other', `ps.${run}@example.com`)
const kiran = await member('Kiran Casual', `pk.${run}@example.com`)
const admin = await user(`pa.${run}@example.com`, 'Prog Admin', { role: 'super_admin' })

const browser = await chromium.launch()
const pageErrors = []
async function session(role, email, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000); page.setDefaultTimeout(30000)
  page.on('pageerror', e => pageErrors.push(`${page.url()} :: ${e.message}`))
  const TAG = { owner: /Full command center/, member: /Your gym, in your pocket/, trainer: /Coach view/ }
  await page.goto(`${BASE}/login`); await page.getByRole('button', { name: TAG[role] }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
  return { ctx, page }
}
const V = (page, sel) => page.locator(sel).locator('visible=true')
const sessionsOf = async (uid) => (await db.collection('workout_sessions').where('memberId', '==', uid).get()).docs.map(d => ({ id: d.id, ...d.data() }))
const achOf = async (uid) => (await db.collection('progress_achievements').where('memberId', '==', uid).get()).docs.map(d => d.data())

async function addExercise(page, name) {
  await V(page, '[data-testid="add-exercise-empty"], [data-testid="add-exercise"]').first().waitFor()
  await V(page, '[data-testid="add-exercise-empty"], [data-testid="add-exercise"]').first().click()
  await V(page, '[data-testid="exercise-search"]').first().fill(name)
  await V(page, '[data-testid="pick-exercise"]').filter({ hasText: name }).first().click()
  await V(page, '[data-testid="log-entry"]').filter({ hasText: name }).first().waitFor()
}
async function fillSets(page, entryIdx, sets) {
  const entry = V(page, 'section').filter({ has: page.locator('[data-testid="log-entry"]') }).nth(entryIdx)
  for (let i = 0; i < sets.length; i++) {
    if (i > 0) await entry.getByTestId('add-set').click()
    const row = entry.locator('[data-testid="set-row"]').nth(i)
    for (const [k, v] of Object.entries(sets[i])) await row.getByTestId(`set-${k}`).fill(String(v))
  }
}
async function saveAndLand(page) {
  await V(page, '[data-testid="save-workout"]').first().click()
  await page.waitForURL(u => new URL(u).pathname === '/portal/progress', { timeout: 60000 })
}

const m = await session('member', ravi.email)
const DB = 'Dumbbell Bench Press'

await step('Member menu shows BGM Progress; empty overview invites a first log', async () => {
  await m.page.goto(`${BASE}/portal/progress`)
  await V(m.page, '[data-testid="log-first"]').first().waitFor()
  assert(await m.page.getByRole('link', { name: 'BGM Progress' }).count() > 0, 'menu item missing')
})

await step('Log a dumbbell workout with 3 sets; saved in kg with the per-dumbbell hint', async () => {
  await m.page.goto(`${BASE}/portal/progress/log`)
  await addExercise(m.page, DB)
  await m.page.getByText('Weight of one dumbbell').first().waitFor()
  await fillSets(m.page, 0, [{ weight: 15, reps: 12 }, { weight: 17.5, reps: 10 }, { weight: 20, reps: 8 }])
  await saveAndLand(m.page)
  const s = await sessionsOf(ravi.uid)
  assert(s.length === 1, `sessions ${s.length}`)
  const sets = s[0].entries[0].sets
  assert(sets.length === 3 && sets[2].weightKg === 20 && sets[2].reps === 8 && s[0].gymId === G && s[0].date === ist(0), JSON.stringify(sets))
  const rec = (await db.collection('personal_records').doc(`${ravi.uid}__chest.dumbbell-bench-press`).get()).data()
  assert(rec?.records?.max_weight?.value === 20, 'record max_weight')
  assert((await achOf(ravi.uid)).length === 0, 'first log must not be a PB')
})

await step('Invalid input is refused and nothing is saved', async () => {
  await m.page.goto(`${BASE}/portal/progress/log`)
  await addExercise(m.page, 'Lat Pulldown')
  await fillSets(m.page, 0, [{ weight: -5, reps: 10 }])
  await V(m.page, '[data-testid="save-workout"]').first().click()
  await V(m.page, '[data-testid="log-error"]').first().waitFor()
  assert(/negative/.test(await V(m.page, '[data-testid="log-error"]').first().innerText()), 'error text')
  assert((await sessionsOf(ravi.uid)).length === 1, 'nothing new saved')
})

await step('The unsaved draft survives a reload', async () => {
  await m.page.reload()
  await V(m.page, '[data-testid="set-weight"]').first().waitFor()
  assert(await V(m.page, '[data-testid="set-weight"]').first().inputValue() === '-5', 'draft not restored')
  // Clear it for the next steps.
  await m.page.evaluate(() => localStorage.removeItem('bgm-progress-draft-v1'))
})

await step('Beating the record shows the PB celebration with old and new values', async () => {
  await m.page.goto(`${BASE}/portal/progress/log`)
  await addExercise(m.page, DB)
  await V(m.page, '[data-testid="copy-last"]').first().click()
  const rows = V(m.page, '[data-testid="set-row"]')
  assert(await rows.count() === 3, 'same-as-last-time copies 3 sets')
  await rows.nth(2).getByTestId('set-weight').fill('22.5')
  await V(m.page, '[data-testid="save-workout"]').first().click()
  const list = V(m.page, '[data-testid="pb-list"]').first(); await list.waitFor({ timeout: 60000 })
  const t = await list.innerText()
  assert(/Heaviest weight/.test(t) && /20 kg/.test(t) && /22\.5 kg/.test(t) && /\+2\.5 kg/.test(t), t)
  await V(m.page, '[data-testid="pb-done"]').first().click()
  await m.page.waitForURL(u => new URL(u).pathname === '/portal/progress')
  const a = (await achOf(ravi.uid)).filter(x => !x.voided && x.kind === 'max_weight')
  assert(a.length === 1 && a[0].previous === 20 && a[0].value === 22.5, JSON.stringify(a))
})

await step('A double tap on Save stores the workout once', async () => {
  await m.page.goto(`${BASE}/portal/progress/log`)
  await addExercise(m.page, 'Plank')
  await fillSets(m.page, 0, [{ duration: '1:30' }])
  const btn = V(m.page, '[data-testid="save-workout"]').first()
  await btn.evaluate(b => { b.click(); b.click() })
  await m.page.waitForURL(u => new URL(u).pathname === '/portal/progress', { timeout: 60000 })
  const planks = (await sessionsOf(ravi.uid)).filter(s => s.exerciseIds.includes('core.plank'))
  assert(planks.length === 1 && planks[0].entries[0].sets[0].durationSec === 90, `plank sessions ${planks.length}`)
})

await step('Editing the first workout above the PB voids the later PB (history stays consistent)', async () => {
  const first = (await sessionsOf(ravi.uid)).find(s => s.exerciseIds.includes('chest.dumbbell-bench-press') && s.entries[0].sets[2].weightKg === 20)
  await m.page.goto(`${BASE}/portal/progress/log?id=${first.id}`)
  const rows = V(m.page, '[data-testid="set-row"]'); await rows.first().waitFor()
  await rows.nth(2).getByTestId('set-weight').fill('25')
  await V(m.page, '[data-testid="save-workout"]').first().click()
  await m.page.waitForURL(u => new URL(u).pathname === '/portal/progress', { timeout: 60000 })
  const a = (await achOf(ravi.uid)).filter(x => x.kind === 'max_weight')
  assert(a.length >= 1 && a.every(x => x.voided), `PB should be voided: ${JSON.stringify(a.map(x => [x.value, x.voided]))}`)
  const rec = (await db.collection('personal_records').doc(`${ravi.uid}__chest.dumbbell-bench-press`).get()).data()
  assert(rec.records.max_weight.value === 25 && rec.records.max_weight.sessionId === first.id, JSON.stringify(rec.records.max_weight))
  assert((await db.collection('workout_sessions').doc(first.id).get()).data().version === 2, 'version bumped')
})

await step('Deleting a workout (with confirmation) recalculates personal bests', async () => {
  await m.page.goto(`${BASE}/portal/progress/history`)
  const before = (await sessionsOf(ravi.uid)).length
  const first = (await sessionsOf(ravi.uid)).find(s => s.entries[0].sets[2]?.weightKg === 25)
  await V(m.page, '[data-testid="history-item"]').first().waitFor()
  const card = V(m.page, 'section').filter({ hasText: '25 kg each' }).last()
  await card.getByTestId('delete-workout').click()
  await V(m.page, '[data-testid="confirm-delete"]').first().click()
  await m.page.getByText(/Workout deleted/).first().waitFor()
  assert((await sessionsOf(ravi.uid)).length === before - 1 && !(await db.collection('workout_sessions').doc(first.id).get()).exists, 'deleted')
  const rec = (await db.collection('personal_records').doc(`${ravi.uid}__chest.dumbbell-bench-press`).get()).data()
  assert(rec.records.max_weight.value === 22.5, `record now ${rec.records.max_weight.value}`)
})

await step('Switching to lb changes the display only, not saved data', async () => {
  await m.page.goto(`${BASE}/portal/progress`)
  await V(m.page, '[data-testid="progress-settings"]').first().click()
  await V(m.page, '[role="radio"]').filter({ hasText: /^lb$/ }).first().click()
  await m.page.getByText('Saved', { exact: true }).first().waitFor()
  await m.page.goto(`${BASE}/portal/progress/history`)
  await m.page.getByText(/49\.5 lb each/).first().waitFor() // 22.5 kg
  const s = (await sessionsOf(ravi.uid)).find(x => x.exerciseIds.includes('chest.dumbbell-bench-press'))
  assert(s.entries[0].sets[2].weightKg === 22.5, 'stored kg unchanged')
  await m.page.goto(`${BASE}/portal/progress`); await V(m.page, '[data-testid="progress-settings"]').first().click()
  await V(m.page, '[role="radio"]').filter({ hasText: /^kg$/ }).first().click(); await m.page.getByText('Saved', { exact: true }).first().waitFor()
})

await step('Custom exercise: create a timed one and log it', async () => {
  await m.page.goto(`${BASE}/portal/progress/exercises`)
  await V(m.page, '[data-testid="create-custom-open"]').first().click()
  await V(m.page, '[data-testid="custom-name"]').first().fill('Wall Sit')
  await m.page.getByLabel(/^Time/).check()
  await V(m.page, '[data-testid="create-custom-save"]').first().click()
  await V(m.page, '[data-testid="exercise-name"]').first().waitFor()
  assert((await V(m.page, '[data-testid="exercise-name"]').first().innerText()) === 'Wall Sit', 'detail page')
  await V(m.page, '[data-testid="log-this"]').first().click()
  await V(m.page, '[data-testid="set-duration"]').first().fill('0:45')
  await saveAndLand(m.page)
  const custom = (await db.collection('exercises').where('memberId', '==', ravi.uid).get()).docs
  assert(custom.length === 1 && custom[0].data().scope === 'member' && custom[0].data().gymId === G, 'custom stored')
})

await step('Exercise page: records, chart, insights and guidance', async () => {
  await m.page.goto(`${BASE}/portal/progress/exercises/${encodeURIComponent('chest.dumbbell-bench-press')}`)
  await V(m.page, '[data-testid="exercise-records"]').first().waitFor()
  assert((await V(m.page, '[data-testid="exercise-records"]').first().innerText()).includes('22.5 kg each'), 'record shown')
  await V(m.page, '.recharts-line').first().waitFor()
  await V(m.page, '[data-testid="insights"]').first().waitFor()
  for (const h of ['Steps', 'Common mistakes', 'Safety']) await m.page.getByRole('heading', { name: h }).first().waitFor()
  await m.page.goto(`${BASE}/portal/progress/records`)
  await V(m.page, '[data-testid="records-list"]').first().first().waitFor()
})

const ravisWorkout = (await sessionsOf(ravi.uid))[0]
const ravisCustom = (await db.collection('exercises').where('memberId', '==', ravi.uid).get()).docs[0].id

await step("Another member can't open Ravi's workout or custom exercise", async () => {
  const s = await session('member', sana.email)
  await s.page.goto(`${BASE}/portal/progress/log?id=${ravisWorkout.id}`)
  await s.page.getByText('Workout not found.').first().waitFor()
  await s.page.goto(`${BASE}/portal/progress/exercises/custom.${ravisCustom}`)
  await s.page.getByText('Exercise not found.').first().waitFor()
  await s.page.goto(`${BASE}/portal/progress/history`)
  await s.page.getByText('No workouts yet').first().waitFor()
  await s.ctx.close()
})

await step('The owner cannot open BGM Progress', async () => {
  const o = await session('owner', owner.email)
  await o.page.goto(`${BASE}/portal/progress/history`)
  await o.page.waitForURL(u => !new URL(u).pathname.startsWith('/portal'), { timeout: 30000 })
  await o.ctx.close()
})

await step('Trainer sees nothing until the member shares; then a read-only view', async () => {
  const t = await session('trainer', tUser.email)
  await t.page.goto(`${BASE}/trainer/progress`)
  await V(t.page, '[data-testid="not-shared"]').first().waitFor()
  await m.page.goto(`${BASE}/portal/progress`)
  await V(m.page, '[data-testid="progress-settings"]').first().click()
  await V(m.page, '[data-testid="share-trainer"]').first().click()
  await m.page.getByText('Saved', { exact: true }).first().waitFor()
  assert((await db.collection('progress_prefs').doc(ravi.uid).get()).data().shareWithTrainer === true, 'consent stored')
  await t.page.reload()
  await V(t.page, '[data-testid="trainer-progress-shared"]').first().waitFor()
  await t.page.getByText('Dumbbell Bench Press').first().waitFor()
  await t.ctx.close()
})

await step('Quick PB: a new member adds a best in two taps; it becomes the starting point', async () => {
  const k = await session('member', kiran.email)
  globalThis.__k = k
  await k.page.goto(`${BASE}/portal/progress`)
  await V(k.page, '[data-testid="quick-first"]').first().click()
  await k.page.waitForURL(u => new URL(u).pathname === '/portal/progress/quick')
  await V(k.page, '[data-testid="quick-chip"]').filter({ hasText: /^Barbell Bench Press$/ }).first().click()
  await V(k.page, '[data-testid="quick-weight"]').first().fill('40')
  await k.page.getByRole('button', { name: 'different day?' }).click()
  await V(k.page, '[data-testid="quick-date"]').first().fill(ist(-7))
  await V(k.page, '[data-testid="quick-save"]').first().click()
  await k.page.getByText('Saved as your starting point').first().waitFor()
  await V(k.page, '[data-testid="quick-best"]').first().waitFor()
  assert((await V(k.page, '[data-testid="quick-best"]').first().innerText()).trim() === '40 kg', 'best shown')
  const s = await sessionsOf(kiran.uid)
  assert(s.length === 1 && s[0].quick === true && s[0].entries[0].sets[0].weightKg === 40 && s[0].entries[0].sets[0].reps === 1 && s[0].date === ist(-7), JSON.stringify(s[0]))
})

await step('Quick PB: beating it celebrates simply (no estimate jargon) and draws the line', async () => {
  const { page } = globalThis.__k
  await V(page, '[data-testid="quick-update"]').first().click()
  await V(page, '[data-testid="quick-weight"]').first().fill('45')
  await V(page, '[data-testid="quick-save"]').first().click()
  const list = V(page, '[data-testid="pb-list"]').first(); await list.waitFor()
  const t = await list.innerText()
  assert(/Heaviest weight/.test(t) && /40 kg/.test(t) && /45 kg/.test(t) && !/Estimated/.test(t), t)
  await V(page, '[data-testid="pb-done"]').first().click()
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="quick-best"]')].some(e => e.textContent.trim() === '45 kg'))
  await V(page, '[data-testid="quick-item"] .recharts-area').first().waitFor()
})

await step('Quick PB: a lower entry is saved but the best stays; time exercises via "Other exercise"', async () => {
  const { page } = globalThis.__k
  await V(page, '[data-testid="quick-update"]').first().click()
  await V(page, '[data-testid="quick-weight"]').first().fill('42.5')
  await V(page, '[data-testid="quick-save"]').first().click()
  await page.getByText(/Your best is still 45 kg/).first().waitFor()
  await V(page, '[data-testid="quick-other"]').first().click()
  await V(page, '[data-testid="exercise-search"]').first().fill('Side Plank')
  await V(page, '[data-testid="pick-exercise"]').filter({ hasText: 'Side Plank' }).first().click()
  await V(page, '[data-testid="quick-duration"]').first().fill('1:00')
  await V(page, '[data-testid="quick-save"]').first().click()
  await page.getByText('Saved as your starting point').first().waitFor()
  for (let i = 0; i < 20 && (await sessionsOf(kiran.uid)).length < 4; i++) await sleep(500)
  assert((await sessionsOf(kiran.uid)).length === 4, 'four quick entries')
  await page.goto(`${BASE}/portal/progress/history`)
  assert(await page.getByText('Quick PB', { exact: true }).locator('visible=true').count() >= 4, 'history labels quick PBs')
})

await step('Quick PB on a 375 px phone: no sideways scrolling', async () => {
  const p = await session('member', kiran.email, { width: 375, height: 812 })
  await p.page.goto(`${BASE}/portal/progress/quick`)
  await V(p.page, '[data-testid="quick-item"]').first().waitFor()
  await V(p.page, '[data-testid="quick-chip"]').first().click()
  const over = await p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  const clipped = await p.page.evaluate(() => [...document.querySelectorAll('[data-testid="quick-item"], [data-testid="quick-form"]')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).length)
  assert(over <= 1 && clipped === 0, `overflow ${over}px, clipped ${clipped}`)
  await p.ctx.close(); await globalThis.__k.ctx.close()
})

await step('Super Admin can hide a built-in exercise from members', async () => {
  const a = await session('owner', admin.email)
  await a.page.goto(`${BASE}/super-admin/exercises`)
  await V(a.page, '[data-testid="admin-exercise-list"]').first().waitFor()
  await a.page.getByRole('button', { name: 'Hide Pec Deck Fly' }).click()
  await a.page.getByText(/hidden from members/).first().waitFor()
  await m.page.goto(`${BASE}/portal/progress/exercises`)
  await V(m.page, '[data-testid="library-search"]').first().fill('Pec Deck Fly')
  await m.page.getByText('No exercises match').locator('visible=true').first().waitFor()
  await a.page.getByRole('button', { name: 'Show Pec Deck Fly' }).click()
  await a.page.getByText(/visible to members again/).first().waitFor()
  await a.ctx.close()
})

await step('Phone (375 px): log screen fits without sideways scrolling and the Progress tab shows', async () => {
  const p = await session('member', ravi.email, { width: 375, height: 812 })
  await p.page.goto(`${BASE}/portal/progress/log`)
  await addExercise(p.page, DB)
  await V(p.page, '[data-testid="set-row"]').first().waitFor()
  const over = await p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert(over <= 1, `overflow ${over}px`)
  assert(await V(p.page, 'nav[aria-label="Primary"] a[href="/portal/progress"]').count() === 1, 'Progress tab missing')
  await p.page.evaluate(() => localStorage.removeItem('bgm-progress-draft-v1'))
  await p.ctx.close()
})

await step('Turning the flag off hides the feature and blocks the server actions', async () => {
  await flagsRef.set({ flags: { bgm_progress: { mode: 'off', gyms: [] } } })
  await sleep(31000)
  await m.page.goto(`${BASE}/portal/progress`)
  await m.page.getByText(/not available for your gym/).first().waitFor()
  assert(await m.page.getByRole('link', { name: 'BGM Progress' }).count() === 0, 'menu item still shown')
  await flagsRef.delete(); await sleep(31000)
})

await m.ctx.close(); await browser.close()
const realErrors = pageErrors.filter(e => !/Failed to fetch|NEXT_REDIRECT|ResizeObserver/.test(e))
if (realErrors.length) { failed++; console.log('FAIL  page errors:\n      ' + realErrors.slice(0, 5).join('\n      ')) } else console.log('PASS  no page errors')
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
