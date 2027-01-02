import { getAppUrl } from '@/lib/url-builder'
import { listLiveSitesForSitemap } from '@/lib/server/website/public'

// Public pages only. Signed-in areas are excluded (see robots.js).
export const revalidate = 3600

const PAGES = [
  ['', 1.0, 'weekly'],
  ['/register', 0.8, 'monthly'],
  ['/login', 0.5, 'yearly'],
  ['/contact', 0.6, 'yearly'],
  ['/privacy', 0.3, 'yearly'],
  ['/terms', 0.3, 'yearly'],
  ['/refund', 0.3, 'yearly'],
  ['/shipping', 0.3, 'yearly'],
  ['/security', 0.3, 'yearly'],
]

export default async function sitemap() {
  const base = getAppUrl()
  const pages = PAGES.map(([path, priority, changeFrequency]) => ({ url: `${base}${path}`, changeFrequency, priority }))
  // Each published gym website also has its own sitemap at /s/<slug>/sitemap.xml.
  const gyms = (await listLiveSitesForSitemap()).map(s => ({
    url: `${base}/s/${s.slug}`,
    ...(s.publishedAt ? { lastModified: new Date(s.publishedAt) } : {}),
    changeFrequency: 'weekly',
    priority: 0.7,
  }))
  return [...pages, ...gyms]
}
