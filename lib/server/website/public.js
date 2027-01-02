// Public site loading, shared by the page, its metadata and the sitemap.
import { cache } from 'react'
import { adminDb } from '@/lib/firebase/server'
import { validateSlug } from '@/lib/domain/website/slug'
import { normalizeSite } from '@/lib/domain/website/schema'
import { getLiveSiteBySlug, getPublicCatalog, findRenamedSlug } from '@/lib/server/website/store'
import { isEnabled } from '@/lib/server/flags'

const imageHosts = () => [process.env.FIREBASE_STORAGE_EMULATOR_HOST].filter(Boolean)

/** { status: 'live', site, catalog, gymId } | { status: 'unavailable' } | { status: 'moved', to } | { status: 'missing' } */
export const loadPublicSite = cache(async (slugRaw) => {
  if (!adminDb) return { status: 'missing' }
  const v = validateSlug(slugRaw)
  if (v.error) return { status: 'missing' }
  const live = await getLiveSiteBySlug(v.slug)
  if (!live) {
    const to = await findRenamedSlug(v.slug)
    return to ? { status: 'moved', to } : { status: 'missing' }
  }
  if (live.status !== 'live' || !(await isEnabled('website_studio', live.gymId))) return { status: 'unavailable', gymId: live.gymId }
  const [catalog] = await Promise.all([getPublicCatalog(live.gymId)])
  return { status: 'live', gymId: live.gymId, slug: v.slug, site: normalizeSite(live.content, { imageHosts: imageHosts() }), catalog, publishedAt: live.publishedAt }
})

export function findPage(site, path = []) {
  const slug = (path || []).join('/')
  return site.pages.find(p => p.slug === slug) || null
}

/** Search-engine text for a page, built only from what the owner wrote. */
export function pageSeo(site, page) {
  const name = site.info.name || 'Gym'
  const where = site.info.city ? ` in ${site.info.city}` : ''
  const hero = page.sections.find(s => s.type === 'hero' && s.enabled)?.props
  const about = page.sections.find(s => s.type === 'about' && s.enabled)?.props
  const title = page.seo.title || (page.type === 'home' ? `${name}${where ? ` — gym${where}` : ''}` : `${page.title} · ${name}`)
  const description = page.seo.description || hero?.subtitle || about?.body?.slice(0, 160) || site.info.tagline || `${name}${where}. Membership plans, trainers, timings and contact details.`
  const image = page.seo.image?.url || hero?.image?.url || null
  return { title: title.slice(0, 70), description: description.slice(0, 170), image }
}

/** Published gym websites for the main sitemap: [{ slug, publishedAt }]. Best effort; [] on any error. */
export async function listLiveSitesForSitemap(max = 2000) {
  if (!adminDb) return []
  try {
    const snap = await adminDb.collection('gym_websites').where('status', '==', 'live').limit(max).get()
    const out = []
    for (const d of snap.docs) {
      const w = d.data()
      if (!w.slug || !w.liveVersionId) continue
      if (!(await isEnabled('website_studio', d.id))) continue
      const gym = await adminDb.collection('gyms').doc(d.id).get()
      if (!gym.exists || String(gym.data().status || 'Active').toLowerCase() !== 'active') continue
      out.push({ slug: w.slug, publishedAt: w.publishedAt || null })
    }
    return out
  } catch { return [] }
}
