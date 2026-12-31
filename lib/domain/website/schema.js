// Website Studio content model (pure; no database). One JSON document per gym:
// branding + gym info + pages → sections. Everything an owner types is plain
// text (never HTML), clipped to sane lengths, and every list is capped, so a
// saved site can always be rendered safely by any template.

export const TEMPLATES = [
  { id: 'premium', name: 'Premium Fitness', blurb: 'Dark and premium. Big photography, bold type and a strong call to action.', theme: 'dark', primary: '#e11d48', accent: '#f59e0b', font: 'modern', buttons: 'pill' },
  { id: 'club', name: 'Modern Fitness Club', blurb: 'Bright and clean. Built around your membership plans.', theme: 'light', primary: '#2563eb', accent: '#06b6d4', font: 'modern', buttons: 'rounded' },
  { id: 'strength', name: 'Strength & Bodybuilding', blurb: 'Raw and powerful. Poster-style headings on near-black steel.', theme: 'dark', primary: '#dc2626', accent: '#a3a3a3', font: 'bold', buttons: 'square' },
  { id: 'wellness', name: 'Minimal Wellness', blurb: 'Calm and elegant. Warm light tones, serif headings and lots of space.', theme: 'light', primary: '#4d7c0f', accent: '#b45309', font: 'elegant', buttons: 'pill' },
  { id: 'studio', name: 'Sports & Fitness Studio', blurb: 'Energetic and athletic. Bold colour blocks and a trainer-first layout.', theme: 'light', primary: '#7c3aed', accent: '#f97316', font: 'athletic', buttons: 'rounded' },
]
export const TEMPLATE_IDS = TEMPLATES.map(t => t.id)
export const FONTS = { modern: 'Modern (clean sans-serif)', bold: 'Bold (condensed, poster style)', elegant: 'Elegant (serif headings)', athletic: 'Athletic (sporty condensed)' }
export const BUTTON_STYLES = { pill: 'Pill', rounded: 'Rounded', square: 'Square' }
export const FACILITY_ICONS = ['dumbbell', 'heart', 'bike', 'flame', 'users', 'timer', 'shower', 'parking', 'lock', 'leaf', 'zap', 'trophy', 'wifi', 'music', 'sun']
export const CTA_ACTIONS = { join: 'Join now (application form)', visit: 'Book a visit', contact: 'Contact form', call: 'Call the gym', whatsapp: 'WhatsApp the gym', page: 'Go to a page' }

export const PAGE_TYPES = { home: 'Home', about: 'About', plans: 'Membership plans', trainers: 'Trainers', gallery: 'Gallery', facilities: 'Facilities', contact: 'Contact', custom: 'Custom page' }

export const SECTION_TYPES = {
  hero: { label: 'Hero banner', max: 1 },
  about: { label: 'About / our story' },
  facilities: { label: 'Facilities' },
  plans: { label: 'Membership plans' },
  trainers: { label: 'Trainers' },
  gallery: { label: 'Photo gallery' },
  hours: { label: 'Opening hours' },
  contact: { label: 'Contact and map' },
  cta: { label: 'Call-to-action band' },
  faq: { label: 'Questions and answers' },
  text: { label: 'Text block' },
  join: { label: 'Join / enquiry form' },
}

export const LIMITS = { pages: 12, sections: 16, items: 24, images: 60, short: 80, medium: 200, long: 2000 }

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

// ---------------------------------------------------------------- primitives

const str = (v, max = LIMITS.short) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
const longText = (v) => String(v ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, LIMITS.long)
const bool = (v, d = true) => (typeof v === 'boolean' ? v : d)
const hex = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v).toLowerCase() : d)
const oneOf = (v, list, d) => (list.includes(v) ? v : d)
const list = (v, max = LIMITS.items) => (Array.isArray(v) ? v.slice(0, max) : [])
const id = (v, prefix) => (/^[A-Za-z0-9_-]{1,40}$/.test(String(v || '')) ? String(v) : `${prefix}${Math.random().toString(36).slice(2, 10)}`)
const time = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : '')

/** Only images uploaded through BGM (or the configured emulator) may appear on a site. */
export function isAllowedImage(url, extraHosts = []) {
  try {
    const u = new URL(String(url))
    if (u.protocol === 'https:' && u.hostname === 'firebasestorage.googleapis.com') return true
    return extraHosts.includes(u.host)
  } catch { return false }
}
const image = (v, ctx) => {
  if (!v) return null
  const url = typeof v === 'string' ? v : v.url
  if (!isAllowedImage(url, ctx.imageHosts)) return null
  return { url, alt: str(v.alt, LIMITS.medium), ...(v.mediaId ? { mediaId: str(v.mediaId, 40) } : {}) }
}
const phone = (v) => str(v, 20).replace(/[^\d+\s-]/g, '')
const email = (v) => { const e = str(v, 120).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : '' }
const url = (v) => { const s = str(v, 300); try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : '' } catch { return '' } }

function cta(v, d) {
  const c = v && typeof v === 'object' ? v : d || {}
  return { label: str(c.label, 40), action: oneOf(c.action, Object.keys(CTA_ACTIONS), 'join'), page: str(c.page, 40) }
}

// ---------------------------------------------------------------- sections

function sectionProps(type, p = {}, ctx) {
  switch (type) {
    case 'hero': return { eyebrow: str(p.eyebrow, 60), headline: str(p.headline, 120), subtitle: str(p.subtitle, LIMITS.medium), image: image(p.image, ctx), primaryCta: cta(p.primaryCta, { label: 'Join now', action: 'join' }), secondaryCta: cta(p.secondaryCta, { label: 'Book a visit', action: 'visit' }), showSecondary: bool(p.showSecondary, true) }
    case 'about': return { heading: str(p.heading), body: longText(p.body), mission: str(p.mission, 300), years: Math.max(0, Math.min(200, Math.round(Number(p.years) || 0))), achievements: list(p.achievements, 8).map(a => str(a, 120)).filter(Boolean), image: image(p.image, ctx) }
    case 'facilities': return { heading: str(p.heading), intro: str(p.intro, LIMITS.medium), items: list(p.items, 16).map(i => ({ id: id(i?.id, 'f'), title: str(i?.title, 60), text: str(i?.text, 200), icon: oneOf(i?.icon, FACILITY_ICONS, 'dumbbell') })).filter(i => i.title) }
    case 'plans': return { heading: str(p.heading), intro: str(p.intro, LIMITS.medium), planIds: list(p.planIds, 12).map(x => str(x, 60)).filter(Boolean), joiningFee: str(p.joiningFee, 60), offer: str(p.offer, 120), ctaLabel: str(p.ctaLabel, 30) }
    case 'trainers': return { heading: str(p.heading), intro: str(p.intro, LIMITS.medium), trainerIds: list(p.trainerIds, 16).map(x => str(x, 60)).filter(Boolean), qualifications: Object.fromEntries(Object.entries(p.qualifications && typeof p.qualifications === 'object' ? p.qualifications : {}).slice(0, 16).map(([k, v]) => [str(k, 60), str(v, 120)])) }
    case 'gallery': return { heading: str(p.heading), intro: str(p.intro, LIMITS.medium), images: list(p.images, LIMITS.images).map(i => { const im = image(i, ctx); return im && { ...im, caption: str(i.caption, 120) } }).filter(Boolean) }
    case 'hours': return { heading: str(p.heading), note: str(p.note, LIMITS.medium) }
    case 'contact': return { heading: str(p.heading), intro: str(p.intro, LIMITS.medium), showMap: bool(p.showMap, true), showForm: bool(p.showForm, true) }
    case 'cta': return { heading: str(p.heading, 120), text: str(p.text, LIMITS.medium), button: cta(p.button, { label: 'Join now', action: 'join' }) }
    case 'faq': return { heading: str(p.heading), items: list(p.items, 16).map(i => ({ id: id(i?.id, 'q'), q: str(i?.q, 160), a: str(i?.a, 800) })).filter(i => i.q && i.a) }
    case 'text': return { heading: str(p.heading, 120), body: longText(p.body) }
    case 'join': return { heading: str(p.heading), text: str(p.text, LIMITS.medium), defaultType: oneOf(p.defaultType, ['join', 'visit', 'contact'], 'join') }
    default: return null
  }
}

function normalizeSection(s, ctx) {
  const type = String(s?.type || '')
  if (!SECTION_TYPES[type]) return null
  const props = sectionProps(type, s.props || {}, ctx)
  return props && { id: id(s.id, 's'), type, enabled: bool(s.enabled, true), props }
}

// ---------------------------------------------------------------- whole site

export function normalizePageSlug(v) {
  return String(v || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
}

/**
 * Clean any incoming site document. Unknown fields are dropped, text is
 * clipped, images must come from BGM storage, page slugs are unique and the
 * home page always exists. `ctx.imageHosts` adds allowed hosts (emulator).
 */
export function normalizeSite(raw = {}, ctx = {}) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const tpl = TEMPLATES.find(t => t.id === r.templateId) || TEMPLATES[0]
  const b = r.branding || {}
  const i = r.info || {}
  const site = {
    templateId: tpl.id,
    branding: {
      primary: hex(b.primary, tpl.primary), accent: hex(b.accent, tpl.accent),
      theme: oneOf(b.theme, ['dark', 'light'], tpl.theme), font: oneOf(b.font, Object.keys(FONTS), tpl.font),
      buttons: oneOf(b.buttons, Object.keys(BUTTON_STYLES), tpl.buttons),
      logo: image(b.logo, ctx), favicon: image(b.favicon, ctx),
    },
    info: {
      name: str(i.name, 80), tagline: str(i.tagline, 120), city: str(i.city, 60),
      phone: phone(i.phone), whatsapp: phone(i.whatsapp), email: email(i.email),
      address: str(i.address, 300), mapQuery: str(i.mapQuery, 200),
      hours: list(i.hours, 7).map(h => ({ days: str(h?.days, 40), open: time(h?.open), close: time(h?.close), closed: bool(h?.closed, false) })).filter(h => h.days),
      instagram: url(i.instagram), facebook: url(i.facebook), youtube: url(i.youtube),
      requireDob: bool(i.requireDob, false), privacyNote: str(i.privacyNote, 400),
    },
    pages: [],
  }
  const seen = new Set()
  for (const p of list(r.pages, LIMITS.pages)) {
    const type = oneOf(p?.type, Object.keys(PAGE_TYPES), 'custom')
    let slug = type === 'home' ? '' : normalizePageSlug(p?.slug || p?.title || type)
    if (type !== 'home' && !slug) continue
    if (type === 'home' && seen.has('')) continue
    while (seen.has(slug)) slug = `${slug}-2`.slice(0, 40)
    seen.add(slug)
    site.pages.push({
      id: id(p?.id, 'p'), type, slug, title: str(p?.title, 60) || PAGE_TYPES[type], nav: bool(p?.nav, true),
      seo: { title: str(p?.seo?.title, 70), description: str(p?.seo?.description, 170), image: image(p?.seo?.image, ctx) },
      sections: list(p?.sections, LIMITS.sections).map(s => normalizeSection(s, ctx)).filter(Boolean),
    })
  }
  if (!seen.has('')) site.pages.unshift({ id: 'home', type: 'home', slug: '', title: 'Home', nav: true, seo: { title: '', description: '', image: null }, sections: [] })
  else site.pages.sort((a, b) => (a.type === 'home' ? -1 : b.type === 'home' ? 1 : 0))
  return site
}

/** A complete first draft built only from what the gym has already told BGM. */
export function defaultSite({ gymName = '', phone: ph = '', email: em = '', address = '', city = '' } = {}, templateId = 'premium') {
  const name = gymName || 'Our gym'
  const S = (type, props) => ({ id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, enabled: true, props })
  const home = [
    S('hero', { eyebrow: city ? `Gym in ${city}` : 'Welcome', headline: `Train harder. Get stronger at ${name}.`, subtitle: 'Modern equipment, expert trainers and a community that keeps you coming back.', primaryCta: { label: 'Join now', action: 'join' }, secondaryCta: { label: 'Book a free visit', action: 'visit' } }),
    S('facilities', { heading: 'Everything you need to train', intro: '', items: [
      { title: 'Weight training', text: 'Free weights, racks and benches for every level.', icon: 'dumbbell' },
      { title: 'Cardio zone', text: 'Treadmills, bikes and more.', icon: 'heart' },
      { title: 'Functional training', text: 'Space for circuits, mobility and conditioning.', icon: 'flame' },
      { title: 'Personal training', text: 'Coaching from our trainers.', icon: 'users' },
    ] }),
    S('plans', { heading: 'Membership plans', intro: 'Simple pricing. Pick the plan that fits you.', planIds: [], ctaLabel: 'Choose plan' }),
    S('trainers', { heading: 'Meet our trainers', intro: '', trainerIds: [] }),
    S('about', { heading: `About ${name}`, body: `${name} is a place to train with focus and enjoy it. Tell visitors your story here: when you opened, what makes your gym different and who it is for.`, mission: '', achievements: [] }),
    S('hours', { heading: 'Opening hours' }),
    S('cta', { heading: 'Ready to start?', text: 'Send us your details and we will get back to you.', button: { label: 'Join now', action: 'join' } }),
    S('contact', { heading: 'Visit us', intro: '', showMap: true, showForm: false }),
  ]
  return normalizeSite({
    templateId,
    info: { name, phone: ph, whatsapp: ph, email: em, address, city, mapQuery: address, hours: [{ days: 'Monday – Saturday', open: '06:00', close: '22:00' }, { days: 'Sunday', open: '07:00', close: '12:00' }] },
    pages: [
      { id: 'home', type: 'home', title: 'Home', sections: home },
      { id: 'plans', type: 'plans', slug: 'plans', title: 'Plans', sections: [S('plans', { heading: 'Membership plans', intro: '', planIds: [] }), S('faq', { heading: 'Questions', items: [{ q: 'Can I visit before joining?', a: 'Yes. Book a visit and we will show you around.' }] }), S('join', { heading: 'Apply for membership', defaultType: 'join' })] },
      { id: 'contact', type: 'contact', slug: 'contact', title: 'Contact', sections: [S('contact', { heading: 'Get in touch', showMap: true, showForm: true }), S('hours', { heading: 'Opening hours' })] },
    ],
  })
}

/** A new, empty-but-sensible section of a given type for the editor's "Add section". */
export function newSection(type) {
  const base = {
    hero: { headline: 'Your headline', subtitle: '', primaryCta: { label: 'Join now', action: 'join' } },
    about: { heading: 'About us', body: '' },
    facilities: { heading: 'Facilities', items: [{ title: 'Weight training', icon: 'dumbbell' }] },
    plans: { heading: 'Membership plans', planIds: [] },
    trainers: { heading: 'Our trainers', trainerIds: [] },
    gallery: { heading: 'Gallery', images: [] },
    hours: { heading: 'Opening hours' },
    contact: { heading: 'Contact us', showMap: true, showForm: true },
    cta: { heading: 'Ready to start?', button: { label: 'Join now', action: 'join' } },
    faq: { heading: 'Questions', items: [] },
    text: { heading: 'Heading', body: '' },
    join: { heading: 'Apply for membership', defaultType: 'join' },
  }[type]
  return base ? { id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, enabled: true, props: sectionProps(type, base, {}) } : null
}

export { DAYS }
