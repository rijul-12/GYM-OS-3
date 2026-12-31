// Website Studio (emulators + running app, see run.mjs). Two gyms: create,
// edit, autosave, preview, publish, roll back, unpublish, rename, public
// applications, review, conversion to a member, gym isolation and phone layouts.
import { createRequire } from 'node:module'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { defaultSite, TEMPLATE_IDS } from '../../lib/domain/website/schema.js'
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
async function until(fn, ms = 15000, what = 'condition') { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await sleep(300) } throw new Error(`timed out waiting for ${what}`) }

await Promise.all((await db.collection('rate_limits').get()).docs.map(d => d.ref.delete()))
const run = Date.now().toString(36); const PW = 'Passw0rd!site'; const now = new Date().toISOString()
async function user(email, name, claims) { const u = await auth.createUser({ email, password: PW, displayName: name }); await auth.setCustomUserClaims(u.uid, claims); return u }
async function gym(id, name, email) {
  const o = await user(email, `${name} Owner`, { role: 'owner', gymCode: id })
  await db.collection('gyms').doc(id).set({ gymCode: id, gymName: name, name, ownerUid: o.uid, email, status: 'Active', createdAt: now })
  await db.collection('gym_settings').doc(id).set({ onboarded: true, timezone: 'Asia/Kolkata', currency: '₹ INR', address: '12 MG Road, Pune', phone: '+91 20 5555 0101' })
  await db.collection('gym_subscriptions').doc(id).set({ plan: 'Trial', status: 'Trial', trialEndDate: new Date(Date.now() + 20 * 86400000).toISOString(), createdAt: now })
  await db.collection('users').doc(o.uid).set({ uid: o.uid, role: 'owner', gymCode: id })
  return o
}
const tag = run.slice(-4).toUpperCase()
const G = `GYM-WS-${tag}`, G2 = `GYM-WT-${tag}`
const NAME = `Iron House ${run}`, NAME2 = `Other Club ${run}`
const owner = await gym(G, NAME, `wo.${run}@example.com`)
const owner2 = await gym(G2, NAME2, `wo2.${run}@example.com`)
const gold = await db.collection('plans').add({ gymId: G, name: 'Gold', price: 1500, cycle: 'Monthly', features: ['All equipment', 'Locker'], popular: true })
await db.collection('plans').add({ gymId: G2, name: 'Secret Other Plan', price: 999, cycle: 'Monthly', features: [] })
await db.collection('trainers').add({ gymId: G, name: 'Ravi Coach', specialization: 'Strength', experience: '6', bio: 'Powerlifting coach.', status: 'Active' })
await db.collection('trainers').add({ gymId: G, name: 'Hidden Invited', status: 'Invited' })

// Gym 2 already has a live website (seeded the way the app stores it).
const SLUG2 = `other-${run}`
{
  const content = defaultSite({ gymName: NAME2 }, 'wellness')
  const v = db.collection('website_versions').doc()
  await v.set({ gymId: G2, number: 1, content, templateId: 'wellness', publishedAt: now, publishedBy: owner2.uid })
  await db.collection('website_slugs').doc(SLUG2).set({ gymId: G2, createdAt: now })
  await db.collection('gym_websites').doc(G2).set({ gymId: G2, slug: SLUG2, templateId: 'wellness', status: 'live', draft: content, draftVersion: 1, liveVersionId: v.id, liveNumber: 1, versionCount: 1, publishedAt: now, createdAt: now })
}

const browser = await chromium.launch()
const pageErrors = []
async function session(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(90000)
  page.on('pageerror', e => pageErrors.push(`${page.url()} :: ${e.message}`))
  return { ctx, page }
}
async function login(page, email) {
  await page.goto(`${BASE}/login`)
  await page.getByRole('button', { name: /Full command center/ }).click()
  await page.locator('input[type="email"]').fill(email); await page.locator('input[type="password"]').fill(PW)
  await page.getByRole('button', { name: /^Sign in/ }).click()
  await page.waitForURL(u => !new URL(u).pathname.startsWith('/login'), { timeout: 60000 })
}
const V = (page, id) => page.getByTestId(id).locator('visible=true').first()
const web = async (g = G) => (await db.collection('gym_websites').doc(g).get()).data()
const SLUG = `iron-${run}`

const o = await session(); await login(o.page, owner.email)

await step('Setup: reserved and taken addresses are refused; a free one creates the draft', async () => {
  await o.page.goto(`${BASE}/website-studio`)
  await V(o.page, 'template-strength').click()
  const slug = V(o.page, 'slug-input')
  await slug.fill('admin'); await o.page.getByText('That address is reserved').waitFor()
  await slug.fill(SLUG2); await o.page.getByText('already taken').waitFor()
  assert(await V(o.page, 'create-site').isDisabled(), 'create should be disabled for a taken address')
  await slug.fill(SLUG); await o.page.getByText('This address is available.').waitFor()
  await V(o.page, 'create-site').click()
  await o.page.waitForURL(u => new URL(u).pathname === '/website-studio/editor')
  const w = await until(() => web(), 10000, 'website doc')
  assert(w.slug === SLUG && w.templateId === 'strength' && w.status === 'draft', `bad website doc ${JSON.stringify({ slug: w.slug, t: w.templateId, s: w.status })}`)
  assert(w.draft.info.name === NAME, 'draft prefilled with the gym name')
  assert((await db.collection('website_slugs').doc(SLUG).get()).data().gymId === G, 'slug claimed for this gym')
})

await step('A draft is not public', async () => {
  const p = await session(); await p.page.goto(`${BASE}/s/${SLUG}`)
  await V(p.page, 'site-unavailable').waitFor()
  assert(!(await p.page.content()).includes('Train harder'), 'draft content leaked')
  await p.ctx.close()
})

const H1 = `Lift heavy at Iron ${run}`
await step('Editing autosaves the draft and the live preview shows it', async () => {
  const hero = o.page.locator('[data-testid="section-item"][data-type="hero"]').locator('visible=true').first()
  await hero.getByTestId('section-toggle').click()
  await V(o.page, 'edit-headline').fill(H1)
  await until(async () => (await V(o.page, 'save-state').getAttribute('data-state')) === 'saved' && (await web()).draft.pages[0].sections.find(s => s.type === 'hero').props.headline === H1, 15000, 'autosave')
  const frame = o.page.frameLocator('[data-testid="preview-frame"]')
  await frame.getByText(H1).first().waitFor({ timeout: 15000 })
  assert(await frame.locator('[data-site-root]').first().getAttribute('data-template') === 'strength', 'preview uses the chosen template')
})

await step('Plans section: only this gym’s real plans, at their real price', async () => {
  const frame = o.page.frameLocator('[data-testid="preview-frame"]')
  await frame.getByTestId('site-plan-price').first().waitFor()
  const txt = await frame.locator('[data-testid="site-plans"]').first().innerText()
  assert(/gold/i.test(txt) && txt.includes('₹1,500'), `plan missing: ${txt}`)
  assert(!/secret other plan/i.test(txt), 'another gym’s plan shown')
})

await step('Trainers: only active trainers can be picked, and appear after ticking', async () => {
  const tr = o.page.locator('[data-testid="section-item"][data-type="trainers"]').locator('visible=true').first()
  await tr.getByTestId('section-toggle').click()
  assert(await o.page.getByText('Hidden Invited').count() === 0, 'invited trainer offered')
  await o.page.getByLabel(/Ravi Coach/).locator('visible=true').first().check()
  await o.page.frameLocator('[data-testid="preview-frame"]').getByText('Ravi Coach').first().waitFor({ timeout: 15000 })
})

const pub = await session()
await step('Publish makes the site public; the public page has SEO tags and structured data', async () => {
  await until(async () => (await V(o.page, 'save-state').getAttribute('data-state')) === 'saved', 15000, 'saved')
  await V(o.page, 'editor-publish').click(); await V(o.page, 'confirm-publish').click()
  await until(async () => (await web()).status === 'live', 15000, 'live')
  await pub.page.goto(`${BASE}/s/${SLUG}`)
  await pub.page.getByText(H1).first().waitFor()
  assert(await pub.page.locator('[data-site-root]').first().getAttribute('data-template') === 'strength', 'template')
  assert(await pub.page.getByText('Ravi Coach').count() > 0, 'trainer on live site')
  const canonical = await pub.page.locator('link[rel="canonical"]').getAttribute('href')
  assert(canonical.endsWith(`/s/${SLUG}`), `canonical ${canonical}`)
  assert((await pub.page.title()).includes(NAME), `title ${await pub.page.title()}`)
  assert(await pub.page.locator('meta[property="og:title"]').count() === 1, 'og tags')
  const ld = JSON.parse(await pub.page.locator('script[type="application/ld+json"]').first().innerHTML())
  assert(ld['@type'] === 'ExerciseGym' && ld.name === NAME, 'structured data')
  const sm = await (await fetch(`${BASE}/s/${SLUG}/sitemap.xml`)).text()
  assert(sm.includes(`/s/${SLUG}/plans`) && sm.includes(`/s/${SLUG}</loc>`), 'sitemap lists pages')
})

const H2 = `Second headline ${run}`
await step('Later edits stay private until published; roll back restores the old version', async () => {
  if (!(await o.page.getByTestId('edit-headline').locator('visible=true').count())) await o.page.locator('[data-testid="section-item"][data-type="hero"]').locator('visible=true').first().getByTestId('section-toggle').click()
  await V(o.page, 'edit-headline').fill(H2)
  await until(async () => (await web()).draft.pages[0].sections.find(s => s.type === 'hero').props.headline === H2, 15000, 'autosave 2')
  await pub.page.reload(); await pub.page.getByText(H1).first().waitFor()
  assert(await pub.page.getByText(H2).count() === 0, 'unpublished edit is public')
  await V(o.page, 'editor-publish').click(); await V(o.page, 'confirm-publish').click()
  await until(async () => (await web()).liveNumber === 2, 15000, 'version 2')
  await pub.page.reload(); await pub.page.getByText(H2).first().waitFor()
  await o.page.goto(`${BASE}/website-studio`)
  await V(o.page, 'restore-version').click(); await V(o.page, 'confirm-restore').click()
  await until(async () => (await web()).liveNumber === 3, 15000, 'rollback version')
  await pub.page.reload(); await pub.page.getByText(H1).first().waitFor()
  assert((await web()).draft.pages[0].sections.find(s => s.type === 'hero').props.headline === H2, 'roll back must not change the draft')
})

let appRef = null
await step('A visitor applies from the public site; the right gym gets it, with a notification', async () => {
  await pub.page.goto(`${BASE}/s/${SLUG}/plans`)
  await V(pub.page, 'plan-join').click()
  const d = pub.page.getByTestId('site-dialog'); await d.waitFor()
  await d.getByTestId('enquiry-name').fill('Asha Visitor')
  await d.getByTestId('enquiry-phone').fill('98765 11111')
  await d.getByTestId('enquiry-email').fill(`asha.${run}@example.com`)
  assert(await d.getByTestId('enquiry-plan').inputValue() === gold.id, 'plan preselected from the plan card')
  await sleep(2700) // humans take a moment; instant submissions are treated as bots
  await d.getByTestId('enquiry-submit').click()
  await d.getByText('Please agree to the privacy terms').waitFor()
  await d.getByTestId('enquiry-consent').check(); await d.getByTestId('enquiry-submit').click()
  appRef = await d.getByTestId('enquiry-ref').innerText()
  assert(/^APP-[A-Z0-9]{6}$/.test(appRef), `ref ${appRef}`)
  const snap = await db.collection('website_enquiries').where('applicationId', '==', appRef).get()
  assert(snap.size === 1, 'one enquiry stored')
  const e = snap.docs[0].data()
  assert(e.gymId === G && e.status === 'PENDING_REVIEW' && e.planName === 'Gold' && e.phone === '+919876511111', `stored ${JSON.stringify(e)}`)
  const n = await db.collection('notifications').where('gymId', '==', G).where('targetRole', '==', 'owner').get()
  assert(n.docs.some(x => x.data().message.includes(appRef)), 'owner notified')
})

await step('Sending the same application twice does not create a duplicate', async () => {
  await pub.page.goto(`${BASE}/s/${SLUG}`)
  await V(pub.page, 'hero-primary').click()
  const d = pub.page.getByTestId('site-dialog'); await d.waitFor()
  await d.getByTestId('enquiry-name').fill('Asha Visitor'); await d.getByTestId('enquiry-phone').fill('9876511111'); await d.getByTestId('enquiry-email').fill(`asha.${run}@example.com`)
  await d.getByTestId('enquiry-consent').check(); await sleep(2700); await d.getByTestId('enquiry-submit').click()
  assert(await d.getByTestId('enquiry-ref').innerText() === appRef, 'same reference returned')
  assert((await db.collection('website_enquiries').where('gymId', '==', G).get()).size === 1, 'still one enquiry')
})

await step('Gym isolation: the other owner sees none of it; each address shows only its own gym', async () => {
  const b = await session(); await login(b.page, owner2.email)
  await b.page.goto(`${BASE}/website-studio/enquiries`)
  await b.page.getByText('No enquiries yet').first().waitFor()
  assert(!(await b.page.content()).includes('Asha Visitor'), 'cross-gym enquiry leak')
  await b.page.goto(`${BASE}/website-studio/preview`)
  assert(!(await b.page.content()).includes(H1), 'cross-gym draft leak')
  await b.ctx.close()
  await pub.page.goto(`${BASE}/s/${SLUG2}?gym=${G}`)
  await pub.page.getByText(NAME2).first().waitFor()
  assert(!(await pub.page.content()).includes(NAME), 'gym 2 address showed gym 1 content')
})

await step('Owner reviews: note, status, then converts through the normal Add-member path (once)', async () => {
  await o.page.goto(`${BASE}/website-studio/enquiries`)
  await V(o.page, 'enquiry-row').click()
  const det = o.page.getByTestId('enquiry-detail'); await det.waitFor()
  await det.getByTestId('note-input').fill('Called, visiting Saturday'); await det.getByTestId('note-add').click()
  await det.getByText('Called, visiting Saturday').waitFor()
  await det.getByTestId('status-select').selectOption('CONTACTED')
  await until(async () => (await db.collection('website_enquiries').where('applicationId', '==', appRef).get()).docs[0].data().status === 'CONTACTED', 10000, 'status')
  await det.getByTestId('convert-open').click()
  await V(o.page, 'convert-plan').selectOption(gold.id)
  await V(o.page, 'convert-paid').fill('500')
  await V(o.page, 'convert-confirm').click()
  await det.getByTestId('converted').waitFor({ timeout: 20000 })
  const e = (await db.collection('website_enquiries').where('applicationId', '==', appRef).get()).docs[0].data()
  assert(e.status === 'CONVERTED_TO_MEMBER' && e.memberId, 'converted')
  const m = (await db.collection('members').doc(e.memberId).get()).data()
  assert(m.gymId === G && m.sourceSystem === 'website' && m.websiteApplicationId === appRef && m.plan === 'Gold', `member ${JSON.stringify({ g: m.gymId, s: m.sourceSystem, p: m.plan })}`)
  const tx = await db.collection('member_transactions').where('memberId', '==', e.memberId).get()
  assert(tx.size === 1 && tx.docs[0].data().amount === 500, 'joining payment recorded once')
  assert((await db.collection('members').where('gymId', '==', G).where('email', '==', `asha.${run}@example.com`).get()).size === 1, 'exactly one member')
  assert(await det.getByTestId('convert-open').count() === 0, 'cannot convert twice')
})

await step('Take offline and put back online', async () => {
  await o.page.goto(`${BASE}/website-studio`)
  await V(o.page, 'unpublish').click(); await V(o.page, 'confirm-unpublish').click()
  await until(async () => (await web()).status === 'unpublished', 10000, 'unpublished')
  await pub.page.goto(`${BASE}/s/${SLUG}`); await V(pub.page, 'site-unavailable').waitFor()
  await o.page.reload(); await V(o.page, 'republish').click()
  await until(async () => (await web()).status === 'live', 10000, 'live again')
  await pub.page.reload(); await pub.page.getByText(H1).first().waitFor()
})

const SLUG_NEW = `iron-new-${run}`
await step('Renaming the address keeps the old one working (visitors are forwarded)', async () => {
  await o.page.reload()
  await V(o.page, 'slug-input').fill(SLUG_NEW); await o.page.getByText('This address is available.').waitFor()
  await V(o.page, 'save-slug').click()
  await until(async () => (await web()).slug === SLUG_NEW, 10000, 'renamed')
  await pub.page.goto(`${BASE}/s/${SLUG}/plans`)
  await pub.page.waitForURL(u => new URL(u).pathname === `/s/${SLUG_NEW}/plans`, { timeout: 15000 })
  assert(!(await db.collection('website_slugs').doc(SLUG).get()).exists, 'old slug freed')
})

await step('Visitors cannot reach the owner’s Studio or preview', async () => {
  const v = await session()
  await v.page.goto(`${BASE}/website-studio/preview`)
  assert(new URL(v.page.url()).pathname === '/login', `visitor reached ${v.page.url()}`)
  await v.ctx.close()
})

await step('All five templates fit phones (320–430 px) without sideways scrolling', async () => {
  const problems = []
  for (const t of TEMPLATE_IDS) {
    const w = await web()
    const content = { ...w.draft, templateId: t }
    const v = db.collection('website_versions').doc()
    await v.set({ gymId: G, number: 100 + TEMPLATE_IDS.indexOf(t), content, templateId: t, publishedAt: new Date().toISOString(), publishedBy: 'test' })
    await db.collection('gym_websites').doc(G).update({ liveVersionId: v.id })
    for (const width of [320, 390, 430]) {
      const s = await session({ width, height: 800 })
      for (const path of ['', '/plans', '/contact']) {
        await s.page.goto(`${BASE}/s/${SLUG_NEW}${path}`)
        await s.page.locator(`[data-template="${t}"]`).first().waitFor()
        const over = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        if (over > 1) problems.push(`${t} ${width}px ${path || '/'}: ${over}px`)
      }
      if (width === 390) {
        await s.page.goto(`${BASE}/s/${SLUG_NEW}`)
        await V(s.page, 'site-menu').click(); await s.page.locator('.site-mobile-panel a').locator('visible=true').first().waitFor()
      }
      await s.ctx.close()
    }
  }
  assert(!problems.length, problems.join('; '))
})

await step('Studio screens fit a phone', async () => {
  const s = await session({ width: 390, height: 844 }); await login(s.page, owner.email)
  for (const path of ['/website-studio', '/website-studio/editor', '/website-studio/enquiries']) {
    await s.page.goto(`${BASE}${path}`); await s.page.waitForLoadState('networkidle')
    const over = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert(over <= 1, `${path} overflows by ${over}px`)
  }
  await s.page.goto(`${BASE}/website-studio/editor`)
  await V(s.page, 'mobile-preview').click()
  await V(s.page, 'preview-frame').waitFor()
  await s.ctx.close()
})

await step('Visits are counted (and only the count, no personal data)', async () => {
  // Test browsers say "HeadlessChrome" and are skipped like bots; visit once as a normal phone browser.
  const c = await browser.newContext({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' })
  const pg = await c.newPage(); await pg.goto(`${BASE}/s/${SLUG_NEW}`); await c.close()
  const snap = await until(async () => { const s = await db.collection('website_visits').where('gymId', '==', G).get(); return s.size ? s : null }, 10000, 'visit count')
  const d = snap.docs[0].data()
  assert(d.count > 0 && Object.keys(d).sort().join() === 'count,day,gymId', `visit doc ${JSON.stringify(d)}`)
})

await step('No page errors', async () => { assert(!pageErrors.length, pageErrors.slice(0, 5).join('\n')) })

await browser.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
