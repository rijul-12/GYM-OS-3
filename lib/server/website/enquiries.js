// Website enquiries storage (server only). Every read and write takes the gym
// id from the caller, which gets it from the owner's session or the verified
// public slug — never from the browser.
import crypto from 'crypto'
import { adminDb } from '@/lib/firebase/server'
import { applicationId } from '@/lib/domain/website/enquiry'
import { ENQUIRIES, NOTES } from '@/lib/server/website/store'

const now = () => new Date().toISOString()
const rand = () => crypto.randomInt(0, 1_000_000) / 1_000_000

/**
 * Save a public submission. A repeat of the same phone + type for this gym
 * within 10 minutes (a double tap, a refresh) returns the first application
 * instead of creating a duplicate.
 */
export async function createEnquiry(gymId, enquiry, meta = {}) {
  const key = `${gymId}|${enquiry.type}|${enquiry.phone}`
  const dedupe = crypto.createHash('sha256').update(key).digest('hex').slice(0, 40)
  const lockRef = adminDb.collection('website_enquiry_locks').doc(dedupe)
  return adminDb.runTransaction(async (tx) => {
    const lock = await tx.get(lockRef)
    if (lock.exists && Date.now() - Date.parse(lock.data().at) < 10 * 60 * 1000) {
      return { duplicate: true, applicationId: lock.data().applicationId, id: lock.data().enquiryId }
    }
    const ref = adminDb.collection(ENQUIRIES).doc()
    const appId = applicationId(rand)
    const t = now()
    tx.set(ref, { gymId, applicationId: appId, ...enquiry, status: 'PENDING_REVIEW', memberId: null, source: meta.source || 'website', page: meta.page || null, createdAt: t, updatedAt: t, statusHistory: [{ status: 'PENDING_REVIEW', at: t, by: 'visitor' }] })
    tx.set(lockRef, { gymId, at: t, applicationId: appId, enquiryId: ref.id })
    return { id: ref.id, applicationId: appId }
  })
}

export async function getEnquiry(gymId, id) {
  if (!/^[A-Za-z0-9]{10,40}$/.test(String(id || ''))) return null
  const s = await adminDb.collection(ENQUIRIES).doc(id).get()
  return s.exists && s.data().gymId === gymId ? { id: s.id, ref: s.ref, ...s.data() } : null
}

export async function listEnquiries(gymId) {
  const snap = await adminDb.collection(ENQUIRIES).where('gymId', '==', gymId).get()
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

export async function enquiryCounts(gymId) {
  const snap = await adminDb.collection(ENQUIRIES).where('gymId', '==', gymId).select('status', 'createdAt', 'name', 'type', 'planName', 'applicationId').get()
  const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
  return {
    total: rows.length,
    pending: rows.filter(r => r.status === 'PENDING_REVIEW').length,
    recent: rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5)
      .map(r => ({ id: r.id, name: r.name, type: r.type, planName: r.planName || null, status: r.status, createdAt: r.createdAt, applicationId: r.applicationId })),
  }
}

export async function listNotes(gymId, enquiryId) {
  const snap = await adminDb.collection(NOTES).where('gymId', '==', gymId).where('enquiryId', '==', enquiryId).get()
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
}

export async function addNote(gymId, enquiryId, text, uid) {
  const ref = adminDb.collection(NOTES).doc()
  const note = { gymId, enquiryId, text, authorUid: uid, createdAt: now() }
  await ref.set(note)
  return { id: ref.id, ...note }
}
