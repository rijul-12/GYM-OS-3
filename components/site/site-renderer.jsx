import { Phone } from 'lucide-react'
import { EnquiryProvider, MobileNav } from './site-client'
import { Section, Cta, SocialLinks } from './sections'
import { siteStyle } from './theme'
import { fontVars } from './fonts'
import { getAppUrl } from '@/lib/url-builder'
import './site.css'

/**
 * Renders one page of a gym website. Used by the public site (published
 * content) and the owner's preview (draft content) with the same code, so
 * what owners preview is exactly what visitors get.
 *   base: '/s/<slug>' for the public site, '/website-studio/preview' for preview.
 */
export function SiteRenderer({ site, page, catalog, slug, base, preview = false }) {
  const t = site.templateId
  const info = site.info
  const pageHref = (s) => (s ? `${base}/${s}` : base || '/')
  const navPages = site.pages.filter(p => p.nav)
  const links = navPages.map(p => ({ href: pageHref(p.slug), label: p.title, current: p.slug === page.slug }))
  const shownPlanIds = new Set(site.pages.flatMap(p => p.sections).filter(s => s.type === 'plans' && s.enabled).flatMap(s => s.props.planIds))
  const formPlans = catalog.plans.filter(p => shownPlanIds.size === 0 || shownPlanIds.has(p.id))
  const trainerSections = site.pages.flatMap(p => p.sections).filter(s => s.type === 'trainers' && s.enabled)
  const ctx = {
    t, site, page, catalog, slug, preview, pageHref, formPlans,
    stats: {
      years: site.pages.flatMap(p => p.sections).find(s => s.type === 'about' && s.props.years > 0)?.props.years || 0,
      trainers: new Set(trainerSections.flatMap(s => s.props.trainerIds).filter(id => catalog.trainers.some(x => x.id === id))).size,
      plans: formPlans.length,
    },
  }
  const joinCta = { label: 'Join now', action: 'join' }
  const brand = (
    <a href={pageHref('')} className="site-brand" aria-label={`${info.name || 'Home'} home`}>
      {site.branding.logo?.url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={site.branding.logo.url} alt={site.branding.logo.alt || info.name} className="site-logo" />
        : <span className="site-brand-mark" aria-hidden="true">{(info.name || 'G').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>}
      <span className="site-brand-name">{info.name}</span>
    </a>
  )
  const sections = page.sections.filter(s => s.enabled)
  const startsWithHero = sections[0]?.type === 'hero'

  return (
    <div data-site-root className={`site-root site-t-${t} site-theme-${site.branding.theme} site-font-${site.branding.font} ${fontVars}`} style={siteStyle(site)} data-testid="site-root" data-template={t}>
      <a href="#main" className="site-skip">Skip to content</a>
      <EnquiryProvider slug={slug} plans={formPlans} info={info} preview={preview} page={page.slug}>
        {preview && <div className="site-preview-bar" role="note">Preview of your draft · forms are switched off</div>}
        <header className={`site-header site-header-${t} ${startsWithHero && (t === 'premium' || t === 'strength') ? 'is-over-hero' : ''}`}>
          <div className="site-wrap site-header-inner">
            {brand}
            <nav className="site-nav" aria-label="Site">
              {links.map(l => <a key={l.href} href={l.href} aria-current={l.current ? 'page' : undefined}>{l.label}</a>)}
            </nav>
            <div className="site-header-actions">
              {info.phone && t !== 'wellness' && <a href={`tel:${info.phone.replace(/\s/g, '')}`} className="site-header-phone"><Phone size={16} aria-hidden="true" /><span>{info.phone}</span></a>}
              <Cta cta={joinCta} ctx={ctx} className="site-header-cta" testId="header-join" />
              <MobileNav links={links} cta={<Cta cta={joinCta} ctx={ctx} className="site-btn-block" />} />
            </div>
          </div>
        </header>
        <main id="main" className="site-main">
          {sections.length === 0
            ? <section className="site-section"><div className="site-wrap site-narrow site-center"><h1 className="site-h2">{page.title}</h1><p className="site-muted">This page has no content yet.</p></div></section>
            : sections.map(s => <Section key={s.id} section={s} ctx={ctx} />)}
        </main>
        <footer className="site-footer">
          <div className="site-wrap site-footer-inner">
            <div>
              {brand}
              {info.tagline && <p className="site-muted site-small">{info.tagline}</p>}
              <SocialLinks info={info} />
            </div>
            <nav aria-label="Footer"><ul>{links.map(l => <li key={l.href}><a href={l.href}>{l.label}</a></li>)}</ul></nav>
            <div className="site-small site-muted">
              {info.address && <p>{info.address}</p>}
              {info.phone && <p><a href={`tel:${info.phone.replace(/\s/g, '')}`}>{info.phone}</a></p>}
              {info.email && <p><a href={`mailto:${info.email}`}>{info.email}</a></p>}
            </div>
          </div>
          <div className="site-wrap site-footer-base">
            <p>© {new Date().getFullYear()} {info.name}</p>
            <p>Website by <a href={getAppUrl()} rel="nofollow">BGM</a></p>
          </div>
        </footer>
      </EnquiryProvider>
    </div>
  )
}
