import test from 'node:test'
import assert from 'node:assert/strict'
import { validateSlug, suggestSlug } from '../../lib/domain/website/slug.js'
import { normalizeSite, defaultSite, newSection, TEMPLATE_IDS, SECTION_TYPES } from '../../lib/domain/website/schema.js'
import { validateEnquiry, looksLikeBot, applicationId, MANUAL_STATUSES } from '../../lib/domain/website/enquiry.js'

const IMG = 'https://firebasestorage.googleapis.com/v0/b/x/o/websites%2FG%2Fa.jpg?alt=media&token=t'

test('website addresses: valid, reserved and suggested', () => {
  assert.equal(validateSlug('Iron-House').slug, 'iron-house')
  assert.ok(validateSlug('ab').error)
  assert.ok(validateSlug('iron house').error)
  assert.ok(validateSlug('iron--house').error)
  assert.ok(validateSlug('-iron').error)
  assert.ok(validateSlug('admin').error)
  assert.ok(validateSlug('a'.repeat(41)).error)
  assert.equal(suggestSlug('Iron House Fitness!'), 'iron-house-fitness')
  assert.equal(suggestSlug('Gold’s & Co.'), 'gold-s-and-co')
  assert.ok(validateSlug(suggestSlug('Admin')).slug, 'a reserved name gets a usable suggestion')
  assert.ok(validateSlug(suggestSlug('')).slug)
})

test('site content: unknown fields dropped, text clipped, only BGM images, home page always exists', () => {
  const s = normalizeSite({
    templateId: 'nope', hacked: true,
    branding: { primary: 'red', logo: { url: 'https://evil.example/x.png' } },
    info: { name: 'x'.repeat(500), email: 'not-an-email', instagram: 'javascript:alert(1)' },
    pages: [{ type: 'about', title: 'About', sections: [{ type: 'script', props: {} }, { type: 'about', props: { heading: '<b>Hi</b>', body: 'a\n\n\n\nb', image: { url: IMG, alt: 'gym' } } }] },
      { type: 'about', title: 'About' }],
  })
  assert.equal(s.templateId, 'premium')
  assert.equal(s.hacked, undefined)
  assert.equal(s.branding.primary, '#e11d48')
  assert.equal(s.branding.logo, null)
  assert.equal(s.info.name.length, 80)
  assert.equal(s.info.email, '')
  assert.equal(s.info.instagram, '')
  assert.equal(s.pages[0].type, 'home', 'home is added first')
  const about = s.pages.filter(p => p.type === 'about')
  assert.deepEqual(about.map(p => p.slug), ['about', 'about-2'], 'page addresses stay unique')
  assert.equal(about[0].sections.length, 1, 'unknown section types are dropped')
  assert.equal(about[0].sections[0].props.heading, '<b>Hi</b>', 'text is kept as text (escaped when rendered)')
  assert.equal(about[0].sections[0].props.body, 'a\n\nb')
  assert.equal(about[0].sections[0].props.image.url, IMG)
  assert.equal(normalizeSite({ pages: [{ type: 'home', sections: [{ type: 'hero', props: { image: { url: 'http://firebasestorage.googleapis.com/x' } } }] }] }).pages[0].sections[0].props.image, null, 'plain http images refused')
})

test('site content: normalising twice changes nothing (safe to save repeatedly)', () => {
  const once = normalizeSite(defaultSite({ gymName: 'Iron House', phone: '+91 98765 43210', city: 'Pune' }, 'studio'))
  assert.deepEqual(normalizeSite(once), once)
  assert.equal(once.templateId, 'studio')
  assert.equal(once.info.name, 'Iron House')
  assert.ok(once.pages.length >= 3)
})

test('every template and every section type is usable', () => {
  for (const id of TEMPLATE_IDS) assert.equal(normalizeSite({ templateId: id }).templateId, id)
  for (const type of Object.keys(SECTION_TYPES)) {
    const s = newSection(type)
    assert.equal(s.type, type)
    assert.deepEqual(normalizeSite({ pages: [{ type: 'home', sections: [s] }] }).pages[0].sections[0].props, s.props)
  }
})

const plans = [{ id: 'p1', name: 'Gold', price: 1500 }]
test('applications: required details, real plans only, consent', () => {
  const ok = validateEnquiry({ type: 'join', name: 'Asha Rao', phone: '98765 43210', email: 'ASHA@x.in', planId: 'p1', consent: true }, { plans, todayKey: '2026-12-31' })
  assert.equal(ok.enquiry.phone, '+919876543210')
  assert.equal(ok.enquiry.email, 'asha@x.in')
  assert.equal(ok.enquiry.planName, 'Gold')
  assert.equal(ok.enquiry.planPrice, 1500)
  assert.equal(validateEnquiry({ name: 'A', phone: '9876543210', consent: true }, {}).field, 'name')
  assert.equal(validateEnquiry({ name: 'Asha', phone: '123', consent: true }, {}).field, 'phone')
  assert.equal(validateEnquiry({ type: 'join', name: 'Asha', phone: '9876543210', consent: true }, {}).field, 'email', 'join needs an e-mail for the login invite')
  assert.ok(validateEnquiry({ type: 'visit', name: 'Asha', phone: '9876543210', consent: true }, {}).enquiry, 'visits do not need e-mail')
  assert.equal(validateEnquiry({ type: 'join', name: 'Asha', phone: '9876543210', email: 'a@b.co', planId: 'other-gym-plan', consent: true }, { plans }).field, 'planId')
  assert.equal(validateEnquiry({ type: 'contact', name: 'Asha', phone: '9876543210', consent: true }, {}).field, 'message')
  assert.equal(validateEnquiry({ type: 'visit', name: 'Asha', phone: '9876543210' }, {}).field, 'consent')
  assert.equal(validateEnquiry({ type: 'visit', name: 'Asha', phone: '9876543210', startDate: '2026-01-01', consent: true }, { todayKey: '2026-12-31' }).field, 'startDate')
  assert.equal(validateEnquiry({ type: 'join', name: 'Asha', phone: '9876543210', email: 'a@b.co', consent: true }, { requireDob: true }).field, 'dob')
  assert.equal(validateEnquiry({ type: 'visit', name: 'Asha', phone: '9876543210', dob: '2030-01-01', consent: true }, { todayKey: '2026-12-31' }).field, 'dob')
})

test('applications: bot checks and reference numbers', () => {
  const now = 1_000_000_000
  assert.equal(looksLikeBot({ website: 'http://spam', startedAt: now - 10_000 }, now), true)
  assert.equal(looksLikeBot({ startedAt: now - 500 }, now), true, 'too fast')
  assert.equal(looksLikeBot({ startedAt: 'x' }, now), true)
  assert.equal(looksLikeBot({ startedAt: now - 10_000 }, now), false)
  assert.match(applicationId(), /^APP-[A-HJ-NP-Z2-9]{6}$/)
  assert.ok(!MANUAL_STATUSES.includes('CONVERTED_TO_MEMBER'), 'only a real conversion marks someone a member')
})
