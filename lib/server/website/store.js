// Website Studio storage. The only Website Studio file that knows about
// Firestore, so moving to PostgreSQL later means rewriting this file only.
//
//   gym_websites/{gymId}          slug, templateId, status, draft, draftVersion, live pointer
//   website_slugs/{slug}          { gymId }  — created in a transaction, so one owner per slug
//   website_versions/{id}         immutable published snapshots
//   website_media/{id}            uploaded images (gymId, url, storagePath, …)
//   website_enquiries/{id}        applications from the public site
//   website_enquiry_notes/{id}    owner-only notes
//   website_visits/{gymId}_{day}  { count }
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase/server'

const WEB = 'gym_websites', SLUGS = 'website_slugs', VERSIONS = 'website_versions', MEDIA = 'website_media'
export const ENQUIRIES = 'website_enquiries', NOTES = 'website_enquiry_notes', VISITS = 'website_visits'

const now = () => new Date().toISOString()

export async function getWebsite(gymId) {
  const s = await adminDb.collection(WEB).doc(gymId).get()
  return s.exists ? { id: s.id, ...s.data() } : null
}

export async function isSlugFree(slug, gymId = null) {
  const s = await adminDb.collection(SLUGS).doc(slug).get()
  return !s.exists || s.data().gymId === gymId
}

/** Create the website and claim its slug atomically. */
export async function createWebsite(gymId, { slug, templateId, draft }, uid) {
  return adminDb.runTransaction(async (tx) => {
    const webRef = adminDb.collection(WEB).doc(gymId), slugRef = adminDb.collection(SLUGS).doc(slug)
    const [web, taken] = await Promise.all([tx.get(webRef), tx.get(slugRef)])
    if (web.exists) return { error: 'Your website already exists.' }
    if (taken.exists) return { error: 'That address is already taken. Please choose another.' }
    const t = now()
    tx.set(slugRef, { gymId, createdAt: t })
    tx.set(webRef, { gymId, slug, templateId, status: 'draft', draft, draftVersion: 1, draftUpdatedAt: t, draftUpdatedBy: uid, liveVersionId: null, liveNumber: 0, versionCount: 0, publishedAt: null, createdAt: t, createdBy: uid })
    return { ok: true }
  })
}

export async function changeSlug(gymId, slug, uid) {
  return adminDb.runTransaction(async (tx) => {
    const webRef = adminDb.collection(WEB).doc(gymId), slugRef = adminDb.collection(SLUGS).doc(slug)
    const [web, taken] = await Promise.all([tx.get(webRef), tx.get(slugRef)])
    if (!web.exists) return { error: 'Create your website first.' }
    const old = web.data().slug
    if (old === slug) return { ok: true, slug }
    if (taken.exists && taken.data().gymId !== gymId) return { error: 'That address is already taken. Please choose another.' }
    tx.delete(adminDb.collection(SLUGS).doc(old))
    tx.set(slugRef, { gymId, createdAt: now() })
    tx.update(webRef, { slug, previousSlugs: FieldValue.arrayUnion(old), updatedAt: now(), updatedBy: uid })
    return { ok: true, slug, old }
  })
}

/** Save the draft if nobody else saved since `expectedVersion`. */
export async function saveDraft(gymId, draft, expectedVersion, uid, extra = {}) {
  return adminDb.runTransaction(async (tx) => {
    const ref = adminDb.collection(WEB).doc(gymId)
    const web = await tx.get(ref)
    if (!web.exists) return { error: 'Create your website first.' }
    const cur = web.data().draftVersion || 0
    if (Number(expectedVersion) !== cur) return { conflict: true, error: 'This website was changed in another tab or by another device. Reload to get the latest version.' }
    const t = now()
    tx.update(ref, { draft, draftVersion: cur + 1, draftUpdatedAt: t, draftUpdatedBy: uid, ...extra })
    return { ok: true, draftVersion: cur + 1, savedAt: t }
  })
}

/** Snapshot the current draft as a new live version. */
export async function publishDraft(gymId, uid, { expectedVersion, restoredFrom = null, content = null, templateId = null } = {}) {
  return adminDb.runTransaction(async (tx) => {
    const ref = adminDb.collection(WEB).doc(gymId)
    const web = await tx.get(ref)
    if (!web.exists) return { error: 'Create your website first.' }
    const w = web.data()
    if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== (w.draftVersion || 0)) return { conflict: true, error: 'There are newer changes than the ones you are publishing. Reload and try again.' }
    const number = (w.versionCount || 0) + 1
    const vRef = adminDb.collection(VERSIONS).doc()
    const t = now()
    tx.set(vRef, { gymId, number, content: content || w.draft, templateId: templateId || w.draft?.templateId || w.templateId, publishedAt: t, publishedBy: uid, restoredFrom, draftVersion: w.draftVersion || 0 })
    tx.update(ref, { status: 'live', liveVersionId: vRef.id, liveNumber: number, versionCount: number, publishedAt: t, publishedBy: uid })
    return { ok: true, versionId: vRef.id, number, publishedAt: t, slug: w.slug }
  })
}

export async function getVersion(gymId, versionId) {
  if (!/^[A-Za-z0-9]{10,40}$/.test(String(versionId || ''))) return null
  const s = await adminDb.collection(VERSIONS).doc(versionId).get()
  return s.exists && s.data().gymId === gymId ? { id: s.id, ...s.data() } : null
}

export async function listVersions(gymId, limit = 30) {
  const snap = await adminDb.collection(VERSIONS).where('gymId', '==', gymId).get()
  return snap.docs.map(d => { const v = d.data(); return { id: d.id, number: v.number, publishedAt: v.publishedAt, publishedBy: v.publishedBy, restoredFrom: v.restoredFrom || null, templateId: v.templateId } })
    .sort((a, b) => b.number - a.number).slice(0, limit)
}

export async function urlInAnyVersion(gymId, url) {
  const snap = await adminDb.collection(VERSIONS).where('gymId', '==', gymId).get()
  return snap.docs.some(d => JSON.stringify(d.data().content || {}).includes(url))
}

export async function setStatus(gymId, status, uid) {
  await adminDb.collection(WEB).doc(gymId).update({ status, statusChangedAt: now(), statusChangedBy: uid })
}

// ---------------------------------------------------------------- public reads

/** Live site for a slug, or null. Only ever returns published content. */
export async function getLiveSiteBySlug(slug) {
  const s = await adminDb.collection(SLUGS).doc(slug).get()
  if (!s.exists) return null
  const gymId = s.data().gymId
  const [web, gym] = await Promise.all([getWebsite(gymId), adminDb.collection('gyms').doc(gymId).get()])
  if (!web || web.slug !== slug || !gym.exists) return null
  const gymActive = String(gym.data().status || 'Active').toLowerCase() === 'active'
  if (web.status !== 'live' || !gymActive || !web.liveVersionId) return { gymId, status: 'unavailable' }
  const v = await getVersion(gymId, web.liveVersionId)
  if (!v) return { gymId, status: 'unavailable' }
  return { gymId, status: 'live', slug, content: v.content, publishedAt: v.publishedAt, number: v.number }
}

/** If a slug was renamed, where it moved to (for a permanent redirect). */
export async function findRenamedSlug(slug) {
  const snap = await adminDb.collection(WEB).where('previousSlugs', 'array-contains', slug).limit(1).get()
  return snap.empty ? null : snap.docs[0].data().slug
}

/** Only the public fields of the gym's plans and selected trainers. */
export async function getPublicCatalog(gymId) {
  const [plans, trainers] = await Promise.all([
    adminDb.collection('plans').where('gymId', '==', gymId).get(),
    adminDb.collection('trainers').where('gymId', '==', gymId).get(),
  ])
  return {
    plans: plans.docs.map(d => { const p = d.data(); return { id: d.id, name: String(p.name || ''), price: Number(p.price) || 0, cycle: p.cycle || 'Monthly', features: Array.isArray(p.features) ? p.features.slice(0, 20).map(String) : [], popular: !!(p.popular || p.isPopular) } })
      .filter(p => p.name).sort((a, b) => a.price - b.price),
    trainers: trainers.docs.filter(d => String(d.data().status || '').toLowerCase() === 'active').map(d => { const t = d.data(); return { id: d.id, name: String(t.name || ''), photoURL: t.photoURL || t.photo || null, specialization: t.specialization || t.specialty || '', experience: t.experience || '', bio: String(t.bio || '').slice(0, 600) } })
      .filter(t => t.name),
  }
}

export async function countVisit(gymId, day) {
  try { await adminDb.collection(VISITS).doc(`${gymId}_${day}`).set({ gymId, day, count: FieldValue.increment(1) }, { merge: true }) } catch { /* never block a page on the counter */ }
}

export async function visitStats(gymId, sinceDay) {
  const snap = await adminDb.collection(VISITS).where('gymId', '==', gymId).get()
  const days = snap.docs.map(d => d.data()).filter(d => d.day >= sinceDay)
  const all = snap.docs.map(d => d.data())
  return { last30: days.reduce((n, d) => n + (d.count || 0), 0), total: all.reduce((n, d) => n + (d.count || 0), 0), since: all.map(d => d.day).sort()[0] || null }
}

// ---------------------------------------------------------------- media

export async function addMedia(gymId, m) {
  const ref = adminDb.collection(MEDIA).doc()
  await ref.set({ gymId, ...m, createdAt: now() })
  return { id: ref.id, ...m }
}
export async function listMedia(gymId) {
  const snap = await adminDb.collection(MEDIA).where('gymId', '==', gymId).get()
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}
export async function getMedia(gymId, id) {
  if (!/^[A-Za-z0-9]{10,40}$/.test(String(id || ''))) return null
  const s = await adminDb.collection(MEDIA).doc(id).get()
  return s.exists && s.data().gymId === gymId ? { id: s.id, ...s.data() } : null
}
export async function deleteMediaDoc(id) { await adminDb.collection(MEDIA).doc(id).delete() }
