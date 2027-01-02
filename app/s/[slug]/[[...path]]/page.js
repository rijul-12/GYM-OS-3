import { notFound, permanentRedirect } from 'next/navigation'
import { headers } from 'next/headers'
import { after } from 'next/server'
import { SiteRenderer } from '@/components/site/site-renderer'
import { loadPublicSite, findPage, pageSeo } from '@/lib/server/website/public'
import { countVisit } from '@/lib/server/website/store'
import { getGymContext } from '@/lib/server/session'
import { dateKey } from '@/lib/domain/dates'
import { getAppUrl } from '@/lib/url-builder'

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse/i

export async function generateMetadata({ params }) {
  const { slug, path = [] } = await params
  const r = await loadPublicSite(slug)
  if (r.status !== 'live') return { title: 'Website not available', robots: { index: false, follow: false } }
  const page = findPage(r.site, path)
  if (!page) return { title: 'Page not found', robots: { index: false } }
  const seo = pageSeo(r.site, page)
  const url = `${getAppUrl()}/s/${r.slug}${page.slug ? `/${page.slug}` : ''}`
  const icon = r.site.branding.favicon?.url || r.site.branding.logo?.url
  return {
    title: { absolute: seo.title }, description: seo.description, applicationName: r.site.info.name,
    alternates: { canonical: url },
    openGraph: { title: seo.title, description: seo.description, url, siteName: r.site.info.name, type: 'website', locale: 'en_IN', images: seo.image ? [{ url: seo.image }] : [] },
    twitter: { card: seo.image ? 'summary_large_image' : 'summary', title: seo.title, description: seo.description, images: seo.image ? [seo.image] : [] },
    icons: icon ? { icon: [{ url: icon }], apple: [{ url: icon }] } : { icon: [], apple: [] },
    robots: { index: true, follow: true },
  }
}

function jsonLd(site, slug) {
  const i = site.info
  const data = { '@context': 'https://schema.org', '@type': 'ExerciseGym', name: i.name, url: `${getAppUrl()}/s/${slug}` }
  if (i.phone) data.telephone = i.phone
  if (i.email) data.email = i.email
  if (i.address) data.address = { '@type': 'PostalAddress', streetAddress: i.address, ...(i.city ? { addressLocality: i.city } : {}), addressCountry: 'IN' }
  if (site.branding.logo?.url) data.logo = site.branding.logo.url
  const same = [i.instagram, i.facebook, i.youtube].filter(Boolean)
  if (same.length) data.sameAs = same
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export default async function PublicSitePage({ params }) {
  const { slug, path = [] } = await params
  const r = await loadPublicSite(slug)
  if (r.status === 'moved') permanentRedirect(`/s/${r.to}${path.length ? `/${path.join('/')}` : ''}`)
  if (r.status === 'missing') notFound()
  if (r.status === 'unavailable') {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif', background: '#0b0b0f', color: '#f4f4f5' }} data-testid="site-unavailable">
        <div><h1 style={{ fontSize: 28, margin: '0 0 8px' }}>This website is not available</h1><p style={{ color: '#a1a1aa', margin: 0 }}>Please check back later.</p></div>
      </main>
    )
  }
  const page = findPage(r.site, path)
  if (!page) notFound()

  const ua = (await headers()).get('user-agent') || ''
  if (!BOT.test(ua)) {
    after(async () => {
      try { const { tz } = await getGymContext(r.gymId); await countVisit(r.gymId, dateKey(new Date(), tz)) } catch { /* counting never breaks a page */ }
    })
  }
  return (
    <>
      {page.type === 'home' && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(r.site, r.slug) }} />}
      <SiteRenderer site={r.site} page={page} catalog={r.catalog} slug={r.slug} base={`/s/${r.slug}`} />
    </>
  )
}
