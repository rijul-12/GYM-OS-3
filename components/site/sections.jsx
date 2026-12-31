import { Dumbbell, Heart, Bike, Flame, Users, Timer, ShowerHead, ParkingCircle, Lock, Leaf, Zap, Trophy, Wifi, Music, Sun, Phone, Mail, MapPin, MessageCircle, Clock, Check, ArrowRight, Instagram, Facebook, Youtube } from 'lucide-react'
import { EnquiryButton, EnquiryForm } from './site-client'

// Section components for every template. Templates share the data but not the
// layout: each section switches on `t` (template id) where the design differs.

const ICONS = { dumbbell: Dumbbell, heart: Heart, bike: Bike, flame: Flame, users: Users, timer: Timer, shower: ShowerHead, parking: ParkingCircle, lock: Lock, leaf: Leaf, zap: Zap, trophy: Trophy, wifi: Wifi, music: Music, sun: Sun }
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
const cycleLabel = (c) => ({ Monthly: 'month', Quarterly: '3 months', 'Half-Yearly': '6 months', 'Half Yearly': '6 months', Yearly: 'year', Annual: 'year' }[c] || String(c || '').toLowerCase())
const digits = (p) => String(p || '').replace(/\D/g, '')
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${ap}` }

export function hrefFor(cta, ctx) {
  const a = cta?.action
  if (a === 'call' && ctx.site.info.phone) return `tel:${ctx.site.info.phone.replace(/\s/g, '')}`
  if (a === 'whatsapp' && (ctx.site.info.whatsapp || ctx.site.info.phone)) return `https://wa.me/${digits(ctx.site.info.whatsapp || ctx.site.info.phone)}`
  if (a === 'page') return ctx.pageHref(cta.page || '')
  return null
}

export function Cta({ cta, ctx, variant = 'primary', className = '', testId }) {
  if (!cta?.label) return null
  const cls = `site-btn site-btn-${variant} ${className}`
  const href = hrefFor(cta, ctx)
  const inner = <>{cta.label}{variant === 'primary' && ctx.t !== 'wellness' && <ArrowRight size={18} aria-hidden="true" />}</>
  if (href) return <a href={href} className={cls} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} data-testid={testId}>{inner}</a>
  const type = ['join', 'visit', 'contact'].includes(cta.action) ? cta.action : 'join'
  return <EnquiryButton type={type} className={cls} testId={testId}>{inner}</EnquiryButton>
}

function Img({ img, className = '', sizes, eager = false, ratio }) {
  if (!img?.url) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={img.url} alt={img.alt || ''} className={className} loading={eager ? 'eager' : 'lazy'} decoding="async" sizes={sizes} style={ratio ? { aspectRatio: ratio } : undefined} />
}

function Heading({ t, eyebrow, title, intro, center = false }) {
  if (!title && !eyebrow) return null
  return (
    <div className={`site-head site-head-${t} ${center ? 'site-center' : ''}`}>
      {eyebrow && <p className="site-eyebrow">{eyebrow}</p>}
      {title && <h2 className="site-h2">{title}</h2>}
      {intro && <p className="site-intro">{intro}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- hero

function Hero({ p, ctx }) {
  const { t } = ctx
  const ctas = (
    <div className="site-actions">
      <Cta cta={p.primaryCta} ctx={ctx} testId="hero-primary" />
      {p.showSecondary && <Cta cta={p.secondaryCta} ctx={ctx} variant={t === 'studio' ? 'dark' : 'ghost'} testId="hero-secondary" />}
    </div>
  )
  const img = p.image ? <Img img={p.image} eager className="site-hero-img" sizes="100vw" /> : <div className="site-hero-fallback" aria-hidden="true" />

  if (t === 'club') {
    const stats = [
      ctx.stats.years ? [`${ctx.stats.years}+`, 'years'] : null,
      ctx.stats.trainers ? [ctx.stats.trainers, ctx.stats.trainers === 1 ? 'trainer' : 'trainers'] : null,
      ctx.stats.plans ? [ctx.stats.plans, ctx.stats.plans === 1 ? 'plan' : 'plans'] : null,
    ].filter(Boolean)
    return (
      <section className="site-hero site-hero-club">
        <div className="site-wrap site-hero-grid">
          <div className="site-hero-copy">
            {p.eyebrow && <p className="site-pill">{p.eyebrow}</p>}
            <h1 className="site-h1">{p.headline}</h1>
            {p.subtitle && <p className="site-lead">{p.subtitle}</p>}
            {ctas}
            {stats.length > 0 && <dl className="site-stats">{stats.map(([n, l]) => <div key={l}><dt>{l}</dt><dd>{n}</dd></div>)}</dl>}
          </div>
          <div className="site-hero-media">{img}</div>
        </div>
      </section>
    )
  }
  if (t === 'wellness') {
    return (
      <section className="site-hero site-hero-wellness">
        <div className="site-wrap site-center">
          {p.eyebrow && <p className="site-eyebrow">{p.eyebrow}</p>}
          <h1 className="site-h1">{p.headline}</h1>
          {p.subtitle && <p className="site-lead">{p.subtitle}</p>}
          {ctas}
        </div>
        <div className="site-wrap"><div className="site-hero-arch">{img}</div></div>
      </section>
    )
  }
  if (t === 'studio') {
    return (
      <section className="site-hero site-hero-studio">
        <div className="site-wrap site-bento">
          <div className="site-bento-main">
            {p.eyebrow && <p className="site-tag">{p.eyebrow}</p>}
            <h1 className="site-h1">{p.headline}</h1>
            {p.subtitle && <p className="site-lead">{p.subtitle}</p>}
            {ctas}
          </div>
          <div className="site-bento-img">{img}</div>
          <div className="site-bento-accent">
            <Zap size={28} aria-hidden="true" />
            <p>{ctx.site.info.tagline || 'Train with energy.'}</p>
          </div>
        </div>
      </section>
    )
  }
  // premium + strength: full-bleed photo
  return (
    <section className={`site-hero site-hero-full site-hero-${t}`}>
      <div className="site-hero-bg">{img}</div>
      <div className="site-wrap site-hero-inner">
        {p.eyebrow && <p className="site-eyebrow">{p.eyebrow}</p>}
        <h1 className="site-h1">{p.headline}</h1>
        {p.subtitle && <p className="site-lead">{p.subtitle}</p>}
        {ctas}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- content sections

function About({ p, ctx }) {
  const { t } = ctx
  const paras = String(p.body || '').split(/\n{2,}/).filter(Boolean)
  return (
    <section className="site-section site-about" id="about">
      <div className={`site-wrap ${p.image ? 'site-split' : 'site-narrow'}`}>
        <div>
          <Heading t={t} eyebrow={t === 'wellness' ? 'Our story' : null} title={p.heading} />
          {paras.map((x, i) => <p key={i} className="site-body">{x}</p>)}
          {p.mission && <blockquote className="site-quote">{p.mission}</blockquote>}
          {(p.years > 0 || p.achievements.length > 0) && (
            <ul className="site-achievements">
              {p.years > 0 && <li><strong>{p.years}+</strong> years serving our members</li>}
              {p.achievements.map((a, i) => <li key={i}><Check size={16} aria-hidden="true" />{a}</li>)}
            </ul>
          )}
        </div>
        {p.image && <Img img={p.image} className="site-about-img" sizes="(min-width: 900px) 45vw, 100vw" ratio="4 / 5" />}
      </div>
    </section>
  )
}

function Facilities({ p, ctx }) {
  const { t } = ctx
  if (!p.items.length) return null
  return (
    <section className="site-section site-facilities" id="facilities">
      <div className="site-wrap">
        <Heading t={t} title={p.heading} intro={p.intro} center={t === 'wellness' || t === 'premium'} />
        {t === 'strength' ? (
          <ol className="site-numbered">
            {p.items.map((it, i) => <li key={it.id}><span className="site-num">{String(i + 1).padStart(2, '0')}</span><div><h3 className="site-h3">{it.title}</h3>{it.text && <p>{it.text}</p>}</div></li>)}
          </ol>
        ) : (
          <ul className={`site-fac site-fac-${t}`}>
            {p.items.map((it) => { const I = ICONS[it.icon] || Dumbbell; return <li key={it.id}><span className="site-fac-icon"><I size={22} aria-hidden="true" /></span><h3 className="site-h3">{it.title}</h3>{it.text && <p>{it.text}</p>}</li> })}
          </ul>
        )}
      </div>
    </section>
  )
}

function Plans({ p, ctx }) {
  const { t } = ctx
  const all = ctx.catalog.plans
  const plans = p.planIds.length ? p.planIds.map(id => all.find(x => x.id === id)).filter(Boolean) : all
  return (
    <section className="site-section site-plans" id="plans">
      <div className="site-wrap">
        <Heading t={t} title={p.heading} intro={p.intro} center={t !== 'strength'} />
        {p.offer && <p className="site-offer" data-testid="plans-offer">{p.offer}</p>}
        {plans.length === 0 ? <p className="site-muted site-center">Contact us for current membership prices.</p> : (
          <ul className={`site-plan-list site-plan-${t}`} data-testid="site-plans">
            {plans.map(pl => (
              <li key={pl.id} className={pl.popular ? 'is-popular' : ''} data-testid="site-plan">
                {pl.popular && <span className="site-badge">Most popular</span>}
                <h3 className="site-h3">{pl.name}</h3>
                <p className="site-price"><span data-testid="site-plan-price">{inr(pl.price)}</span><small>/ {cycleLabel(pl.cycle)}</small></p>
                {pl.features.length > 0 && <ul className="site-features">{pl.features.map((f, i) => <li key={i}><Check size={16} aria-hidden="true" />{f}</li>)}</ul>}
                <EnquiryButton type="join" planId={pl.id} className={`site-btn ${pl.popular || t === 'strength' ? 'site-btn-primary' : 'site-btn-ghost'} site-btn-block`} testId="plan-join">{p.ctaLabel || 'Join now'}</EnquiryButton>
              </li>
            ))}
          </ul>
        )}
        {p.joiningFee && <p className="site-muted site-center site-small">Joining fee: {p.joiningFee}</p>}
      </div>
    </section>
  )
}

function Trainers({ p, ctx }) {
  const { t } = ctx
  const all = ctx.catalog.trainers
  const list = p.trainerIds.map(id => all.find(x => x.id === id)).filter(Boolean)
  if (!list.length) return null
  return (
    <section className="site-section site-trainers" id="trainers">
      <div className="site-wrap">
        <Heading t={t} title={p.heading} intro={p.intro} center={t === 'wellness' || t === 'club'} />
        <ul className={`site-trainer-list site-trainer-${t}`}>
          {list.map(tr => (
            <li key={tr.id}>
              <div className="site-trainer-photo">{tr.photoURL ? <Img img={{ url: tr.photoURL, alt: tr.name }} sizes="(min-width: 900px) 25vw, 50vw" /> : <span aria-hidden="true">{tr.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>}</div>
              <div className="site-trainer-body">
                <h3 className="site-h3">{tr.name}</h3>
                {tr.specialization && <p className="site-trainer-spec">{tr.specialization}</p>}
                {(p.qualifications[tr.id] || tr.experience) && <p className="site-small site-muted">{[p.qualifications[tr.id], tr.experience ? `${tr.experience}${/^\d+$/.test(String(tr.experience)) ? ' years experience' : ''}` : ''].filter(Boolean).join(' · ')}</p>}
                {tr.bio && t !== 'club' && <p className="site-small">{tr.bio}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Gallery({ p, ctx }) {
  const { t } = ctx
  if (!p.images.length) return null
  return (
    <section className="site-section site-gallery" id="gallery">
      <div className="site-wrap">
        <Heading t={t} title={p.heading} intro={p.intro} center={t !== 'strength'} />
        <ul className={`site-gal site-gal-${t}`}>
          {p.images.map((im, i) => (
            <li key={`${im.url}-${i}`}>
              <figure><Img img={im} sizes="(min-width: 900px) 33vw, 50vw" />{im.caption && <figcaption>{im.caption}</figcaption>}</figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Hours({ p, ctx }) {
  const h = ctx.site.info.hours
  if (!h.length) return null
  return (
    <section className="site-section site-hours" id="hours">
      <div className="site-wrap site-narrow">
        <Heading t={ctx.t} title={p.heading} center />
        <ul className="site-hours-list">
          {h.map((r, i) => <li key={i}><span>{r.days}</span><span>{r.closed ? 'Closed' : `${fmtTime(r.open)} – ${fmtTime(r.close)}`}</span></li>)}
        </ul>
        {p.note && <p className="site-muted site-center site-small">{p.note}</p>}
      </div>
    </section>
  )
}

function Contact({ p, ctx }) {
  const i = ctx.site.info
  const map = p.showMap && (i.mapQuery || i.address)
  return (
    <section className="site-section site-contact" id="contact">
      <div className="site-wrap site-split">
        <div>
          <Heading t={ctx.t} title={p.heading} intro={p.intro} />
          <ul className="site-contact-list">
            {i.phone && <li><Phone size={18} aria-hidden="true" /><a href={`tel:${i.phone.replace(/\s/g, '')}`}>{i.phone}</a></li>}
            {(i.whatsapp || i.phone) && <li><MessageCircle size={18} aria-hidden="true" /><a href={`https://wa.me/${digits(i.whatsapp || i.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp us</a></li>}
            {i.email && <li><Mail size={18} aria-hidden="true" /><a href={`mailto:${i.email}`}>{i.email}</a></li>}
            {i.address && <li><MapPin size={18} aria-hidden="true" /><span>{i.address}</span></li>}
            {i.hours.length > 0 && <li><Clock size={18} aria-hidden="true" /><span>{i.hours.map(r => `${r.days}: ${r.closed ? 'Closed' : `${fmtTime(r.open)}–${fmtTime(r.close)}`}`).join(' · ')}</span></li>}
          </ul>
          {map && <div className="site-map"><iframe title={`Map: ${i.name || 'gym location'}`} src={`https://www.google.com/maps?q=${encodeURIComponent(i.mapQuery || i.address)}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" /></div>}
        </div>
        {p.showForm && <div className="site-card"><EnquiryForm slug={ctx.slug} plans={ctx.formPlans} info={i} preview={ctx.preview} page={ctx.page.slug} initialType="contact" /></div>}
      </div>
    </section>
  )
}

function CtaBand({ p, ctx }) {
  return (
    <section className={`site-cta-band site-cta-${ctx.t}`}>
      <div className="site-wrap site-cta-inner">
        <div><h2 className="site-h2">{p.heading}</h2>{p.text && <p>{p.text}</p>}</div>
        <Cta cta={p.button} ctx={ctx} variant={ctx.t === 'studio' || ctx.t === 'premium' ? 'dark' : 'primary'} testId="cta-band" />
      </div>
    </section>
  )
}

function Faq({ p, ctx }) {
  if (!p.items.length) return null
  return (
    <section className="site-section site-faq" id="faq">
      <div className="site-wrap site-narrow">
        <Heading t={ctx.t} title={p.heading} center />
        <div className="site-faq-list">{p.items.map(it => <details key={it.id}><summary>{it.q}</summary><p>{it.a}</p></details>)}</div>
      </div>
    </section>
  )
}

function Text({ p, ctx }) {
  const paras = String(p.body || '').split(/\n{2,}/).filter(Boolean)
  if (!p.heading && !paras.length) return null
  return (
    <section className="site-section site-text">
      <div className="site-wrap site-narrow">
        {p.heading && <Heading t={ctx.t} title={p.heading} />}
        {paras.map((x, i) => <p key={i} className="site-body">{x}</p>)}
      </div>
    </section>
  )
}

function Join({ p, ctx }) {
  return (
    <section className="site-section site-join" id="join">
      <div className="site-wrap site-narrow">
        <div className="site-card"><EnquiryForm slug={ctx.slug} plans={ctx.formPlans} info={ctx.site.info} preview={ctx.preview} page={ctx.page.slug} initialType={p.defaultType} heading={p.heading} text={p.text} /></div>
      </div>
    </section>
  )
}

const RENDER = { hero: Hero, about: About, facilities: Facilities, plans: Plans, trainers: Trainers, gallery: Gallery, hours: Hours, contact: Contact, cta: CtaBand, faq: Faq, text: Text, join: Join }

export function Section({ section, ctx }) {
  const C = RENDER[section.type]
  if (!C || !section.enabled) return null
  return <div data-section={section.type} data-section-id={section.id}><C p={section.props} ctx={ctx} /></div>
}

export function SocialLinks({ info }) {
  const links = [[info.instagram, Instagram, 'Instagram'], [info.facebook, Facebook, 'Facebook'], [info.youtube, Youtube, 'YouTube']].filter(([u]) => u)
  if (!links.length) return null
  return <ul className="site-social">{links.map(([u, I, l]) => <li key={l}><a href={u} target="_blank" rel="noopener noreferrer" aria-label={l}><I size={18} /></a></li>)}</ul>
}
