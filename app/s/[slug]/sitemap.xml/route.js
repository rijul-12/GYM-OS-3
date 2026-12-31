import { loadPublicSite } from '@/lib/server/website/public'
import { getAppUrl } from '@/lib/url-builder'

// One sitemap per gym website: only published pages.
export async function GET(_req, { params }) {
  const { slug } = await params
  const r = await loadPublicSite(slug)
  if (r.status !== 'live') return new Response('Not found', { status: 404 })
  const base = `${getAppUrl()}/s/${r.slug}`
  const lastmod = r.publishedAt ? new Date(r.publishedAt).toISOString() : null
  const urls = r.site.pages.map(p => `<url><loc>${base}${p.slug ? `/${p.slug}` : ''}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`).join('')
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=300' } })
}
