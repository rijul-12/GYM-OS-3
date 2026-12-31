'use server'

// Website Studio — owner actions. The gym always comes from the signed-in
// owner's session; nothing here accepts a gym id from the browser.
import crypto from 'crypto'
import { revalidatePath } from 'next/cache'
import { adminDb, adminStorage } from '@/lib/firebase/server'
import { authorize, UNAUTHORIZED, NO_DB, plain, audit, getGymContext, gymDisplayName } from '@/lib/server/session'
import { assertGymWritable } from '@/lib/server/subscription'
import { isEnabled } from '@/lib/server/flags'
import { hit } from '@/lib/server/rate-limit'
import { dateKey, addDaysToKey } from '@/lib/domain/dates'
import { normalizeSite, defaultSite, TEMPLATE_IDS } from '@/lib/domain/website/schema'
import { validateSlug, suggestSlug } from '@/lib/domain/website/slug'
import * as store from '@/lib/server/website/store'
import { enquiryCounts } from '@/lib/server/website/enquiries'
import { getAppUrl } from '@/lib/url-builder'

const OFF = { error: 'Website Studio is not available for your gym yet.' }
const imageHosts = () => [process.env.FIREBASE_STORAGE_EMULATOR_HOST].filter(Boolean)

async function ownerCtx({ write = false } = {}) {
  const session = await authorize('owner')
  if (!session) return { fail: UNAUTHORIZED }
  if (!adminDb) return { fail: NO_DB }
  if (!(await isEnabled('website_studio', session.gymId))) return { fail: OFF }
  if (write) {
    const w = await assertGymWritable(session.gymId)
    if (!w.ok) return { fail: { error: w.error } }
  }
  return { session, gymId: session.gymId }
}

function refreshSite(slug) {
  revalidatePath('/website-studio', 'layout')
  if (slug) revalidatePath(`/s/${slug}`, 'layout')
}

const siteUrl = (slug) => `${getAppUrl()}/s/${slug}`

/** Everything the Studio screens need in one call. */
export async function getStudio() {
  const { fail, session, gymId } = await ownerCtx()
  if (fail) return fail
  const { gym, settings, tz } = await getGymContext(gymId)
  const web = await store.getWebsite(gymId)
  const name = gymDisplayName(gym)
  if (!web) {
    return plain({ exists: false, gymName: name, suggestedSlug: suggestSlug(name), appUrl: getAppUrl() })
  }
  const today = dateKey(new Date(), tz)
  const [catalog, media, versions, counts, visits] = await Promise.all([
    store.getPublicCatalog(gymId), store.listMedia(gymId), store.listVersions(gymId), enquiryCounts(gymId), store.visitStats(gymId, addDaysToKey(today, -29)),
  ])
  void session
  return plain({
    exists: true, gymName: name, appUrl: getAppUrl(), url: siteUrl(web.slug),
    site: { slug: web.slug, status: web.status, templateId: web.draft?.templateId || web.templateId, draft: web.draft, draftVersion: web.draftVersion || 0, draftUpdatedAt: web.draftUpdatedAt, liveNumber: web.liveNumber || 0, publishedAt: web.publishedAt || null, liveVersionId: web.liveVersionId || null },
    catalog, media: media.map(m => ({ id: m.id, url: m.url, width: m.width, height: m.height, alt: m.alt || '', kind: m.kind, createdAt: m.createdAt })),
    versions, enquiries: counts, visits, today,
    defaults: { phone: settings.phone || gym.phone || '', email: settings.email || gym.email || '', address: settings.address || gym.address || '' },
  })
}

export async function checkSlug(raw) {
  const { fail, gymId } = await ownerCtx()
  if (fail) return fail
  const v = validateSlug(raw)
  if (v.error) return { ok: false, error: v.error }
  const free = await store.isSlugFree(v.slug, gymId)
  return { ok: free, slug: v.slug, error: free ? null : 'That address is already taken.' }
}

export async function createSite({ slug, templateId } = {}) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const v = validateSlug(slug)
  if (v.error) return { error: v.error }
  const tpl = TEMPLATE_IDS.includes(templateId) ? templateId : 'premium'
  const { gym, settings } = await getGymContext(gymId)
  const draft = defaultSite({ gymName: gymDisplayName(gym), phone: settings.phone || gym.phone || '', email: settings.email || gym.email || '', address: settings.address || gym.address || '', city: settings.city || gym.city || '' }, tpl)
  const res = await store.createWebsite(gymId, { slug: v.slug, templateId: tpl, draft }, session.uid)
  if (res.error) return res
  await audit(session, 'WEBSITE_CREATED', { slug: v.slug, templateId: tpl })
  refreshSite(v.slug)
  return { success: true, slug: v.slug }
}

export async function updateSlug(raw) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const v = validateSlug(raw)
  if (v.error) return { error: v.error }
  const res = await store.changeSlug(gymId, v.slug, session.uid)
  if (res.error) return res
  await audit(session, 'WEBSITE_ADDRESS_CHANGED', { from: res.old || null, to: v.slug })
  refreshSite(v.slug); if (res.old) refreshSite(res.old)
  return { success: true, slug: v.slug, url: siteUrl(v.slug) }
}

/** Autosave / manual save of the draft. Never touches the live site. */
export async function saveSiteDraft(content, draftVersion) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  if (!(await hit('website_save', session.uid, { limit: 240, windowSeconds: 600 })).ok) return { error: 'Saving too often. Please wait a moment.' }
  const draft = normalizeSite(content, { imageHosts: imageHosts() })
  if (JSON.stringify(draft).length > 400_000) return { error: 'This website is too large to save. Remove some sections or images.' }
  const res = await store.saveDraft(gymId, draft, draftVersion, session.uid, { templateId: draft.templateId })
  if (res.error) return res
  revalidatePath('/website-studio/preview')
  return plain({ success: true, draftVersion: res.draftVersion, savedAt: res.savedAt, draft })
}

export async function publishSite(draftVersion) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const web = await store.getWebsite(gymId)
  if (!web) return { error: 'Create your website first.' }
  if (!web.draft?.info?.name) return { error: 'Add your gym name under Branding before publishing.' }
  const res = await store.publishDraft(gymId, session.uid, { expectedVersion: draftVersion })
  if (res.error) return res
  await audit(session, 'WEBSITE_PUBLISHED', { version: res.number })
  refreshSite(res.slug)
  return { success: true, number: res.number, publishedAt: res.publishedAt, url: siteUrl(res.slug) }
}

export async function unpublishSite() {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const web = await store.getWebsite(gymId)
  if (!web || web.status !== 'live') return { error: 'Your website is not live.' }
  await store.setStatus(gymId, 'unpublished', session.uid)
  await audit(session, 'WEBSITE_UNPUBLISHED', {})
  refreshSite(web.slug)
  return { success: true }
}

/** Make the latest version live again after an unpublish, without new changes. */
export async function republishSite() {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const web = await store.getWebsite(gymId)
  if (!web?.liveVersionId) return { error: 'Nothing has been published yet.' }
  await store.setStatus(gymId, 'live', session.uid)
  await audit(session, 'WEBSITE_REPUBLISHED', { version: web.liveNumber })
  refreshSite(web.slug)
  return { success: true }
}

/** Roll back: an older version becomes live again (recorded as a new version). The draft is not changed. */
export async function restoreVersion(versionId) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const v = await store.getVersion(gymId, versionId)
  if (!v) return { error: 'Version not found.' }
  const res = await store.publishDraft(gymId, session.uid, { content: v.content, templateId: v.templateId, restoredFrom: v.number })
  if (res.error) return res
  await audit(session, 'WEBSITE_ROLLED_BACK', { to: v.number, newVersion: res.number })
  refreshSite(res.slug)
  return { success: true, number: res.number, restoredFrom: v.number }
}

/** Copy an older version into the editor (the live site is not changed). */
export async function loadVersionIntoDraft(versionId, draftVersion) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const v = await store.getVersion(gymId, versionId)
  if (!v) return { error: 'Version not found.' }
  const res = await store.saveDraft(gymId, normalizeSite(v.content, { imageHosts: imageHosts() }), draftVersion, session.uid)
  if (res.error) return res
  return { success: true, draftVersion: res.draftVersion }
}

// ---------------------------------------------------------------- images

const MAX_BYTES = 3 * 1024 * 1024
const TYPES = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/webp': { ext: 'webp', magic: (b) => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
}
function downloadUrl(bucketName, path, token) {
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST
  const base = emulator ? `http://${emulator}` : 'https://firebasestorage.googleapis.com'
  return `${base}/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}`
}

export async function uploadSiteImage({ dataUrl, width, height, alt = '', kind = 'photo' } = {}) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  if (!adminStorage || !process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) return { error: 'Image upload is not configured.' }
  if (!(await hit('website_upload', session.uid, { limit: 60, windowSeconds: 600 })).ok) return { error: 'Too many uploads in a short time. Please wait a moment.' }
  const m = typeof dataUrl === 'string' ? dataUrl.match(/^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/) : null
  const type = m && TYPES[m[1]]
  if (!type) return { error: 'Only JPG, PNG or WebP images are supported.' }
  const buffer = Buffer.from(m[2], 'base64')
  if (buffer.length < 100) return { error: 'The image appears to be empty.' }
  if (buffer.length > MAX_BYTES) return { error: 'The image is too large. Please choose one under 3 MB.' }
  if (!type.magic(buffer)) return { error: 'The file is not a valid image.' }
  if ((await store.listMedia(gymId)).length >= 200) return { error: 'You have reached 200 images. Delete some unused ones first.' }
  try {
    const bucket = adminStorage.bucket()
    const path = `websites/${gymId}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${type.ext}`
    const token = crypto.randomUUID()
    await bucket.file(path).save(buffer, { resumable: false, metadata: { contentType: m[1], cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token, gymId } } })
    const media = await store.addMedia(gymId, {
      url: downloadUrl(bucket.name, path, token), storagePath: path, bytes: buffer.length,
      width: Math.max(1, Math.min(10000, Math.round(Number(width) || 0))) || null, height: Math.max(1, Math.min(10000, Math.round(Number(height) || 0))) || null,
      alt: String(alt || '').slice(0, 200), kind: ['photo', 'logo', 'favicon'].includes(kind) ? kind : 'photo', uploadedBy: session.uid,
    })
    return plain({ success: true, media })
  } catch (e) {
    console.error('website image upload failed:', e.message)
    return { error: 'The image could not be saved. Please try again.' }
  }
}

export async function deleteSiteImage(id) {
  const { fail, session, gymId } = await ownerCtx({ write: true })
  if (fail) return fail
  const media = await store.getMedia(gymId, id)
  if (!media) return { error: 'Image not found.' }
  const web = await store.getWebsite(gymId)
  if (web && JSON.stringify(web.draft || {}).includes(media.url)) return { error: 'This image is used in your website. Remove it from the page first.' }
  if (await store.urlInAnyVersion(gymId, media.url)) return { error: 'This image is in your live website or in a saved version you can roll back to, so it is kept.' }
  try { await adminStorage.bucket().file(media.storagePath).delete() } catch { /* already gone */ }
  await store.deleteMediaDoc(media.id)
  await audit(session, 'WEBSITE_IMAGE_DELETED', { mediaId: media.id })
  return { success: true }
}

/** Draft + catalogue for the owner's private preview. */
export async function getPreviewData() {
  const { fail, gymId } = await ownerCtx()
  if (fail) return fail
  const web = await store.getWebsite(gymId)
  if (!web) return { error: 'Create your website first.' }
  const catalog = await store.getPublicCatalog(gymId)
  return plain({ draft: web.draft, slug: web.slug, catalog, imageHosts: imageHosts() })
}
