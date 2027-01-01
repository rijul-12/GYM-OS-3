'use server'

// Website Studio — owner side of enquiries. Gym always from the session.
import { revalidatePath } from 'next/cache'
import { getPrivacy, redactEnquiry, hides, MASKED } from '@/lib/server/privacy'
import { adminDb } from '@/lib/firebase/server'
import { authorize, UNAUTHORIZED, NO_DB, plain, audit } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'
import { MANUAL_STATUSES } from '@/lib/domain/website/enquiry'
import { normalizeEmail, normalizePhone } from '@/lib/domain/phone'
import * as enq from '@/lib/server/website/enquiries'
import { createMember } from '@/actions/db/members'

async function ctx() {
  const session = await authorize('owner')
  if (!session) return { fail: UNAUTHORIZED }
  if (!adminDb) return { fail: NO_DB }
  if (!(await isEnabled('website_studio', session.gymId))) return { fail: { error: 'Website Studio is not available for your gym yet.' } }
  return { session, gymId: session.gymId }
}
const refresh = () => { revalidatePath('/website-studio', 'layout') }

/** Strip the internal ref before sending to the browser. */
const shape = ({ ref, ...e }) => { void ref; return e }

export async function getEnquiries() {
  const { fail, gymId, session } = await ctx()
  if (fail) return fail
  const privacy = await getPrivacy(session)
  return plain({ enquiries: (await enq.listEnquiries(gymId)).map(e => redactEnquiry(shape(e), privacy)) })
}

export async function getEnquiryDetail(id) {
  const { fail, gymId, session } = await ctx()
  if (fail) return fail
  const e = await enq.getEnquiry(gymId, id)
  if (!e) return { error: 'Application not found.' }
  const [notes, matches] = await Promise.all([enq.listNotes(gymId, id), findMatches(gymId, e)])
  let member = null
  if (e.memberId) {
    const m = await adminDb.collection('members').doc(e.memberId).get()
    if (m.exists && m.data().gymId === gymId) member = { id: m.id, name: m.data().name, status: m.data().status, paymentStatus: m.data().paymentStatus || null, outstanding: m.data().outstandingAmount ?? null, plan: m.data().plan || null }
  }
  const privacy = await getPrivacy(session)
  const hideContacts = hides(privacy, 'contacts'), hideMoney = hides(privacy, 'finance')
  return plain({
    enquiry: redactEnquiry(shape(e), privacy),
    notes: hideContacts ? [] : notes.map(n => ({ id: n.id, text: n.text, createdAt: n.createdAt })),
    notesHidden: hideContacts,
    matches: hideContacts ? matches.map(m => ({ ...m, email: m.email ? MASKED : null, phone: m.phone ? MASKED : null })) : matches,
    member: member && hideMoney ? { ...member, paymentStatus: null, outstanding: MASKED } : member,
  })
}

/** Existing members of this gym with the same e-mail or phone (to link instead of duplicating). */
async function findMatches(gymId, e) {
  const email = normalizeEmail(e.email), phone = normalizePhone(e.phone)
  const snap = await adminDb.collection('members').where('gymId', '==', gymId).get()
  return snap.docs.filter(d => { const m = d.data(); return (email && normalizeEmail(m.email) === email) || (phone && normalizePhone(m.phone) === phone) })
    .slice(0, 5).map(d => ({ id: d.id, name: d.data().name, email: d.data().email || null, phone: d.data().phone || null, status: d.data().status }))
}

export async function setEnquiryStatus(id, status) {
  const { fail, session, gymId } = await ctx()
  if (fail) return fail
  if (!MANUAL_STATUSES.includes(status)) return { error: 'Choose a valid status.' }
  const e = await enq.getEnquiry(gymId, id)
  if (!e) return { error: 'Application not found.' }
  if (e.status === 'CONVERTED_TO_MEMBER') return { error: 'This applicant is already a member. Manage them from the Members page.' }
  const t = new Date().toISOString()
  await e.ref.update({ status, updatedAt: t, statusHistory: [...(e.statusHistory || []), { status, at: t, by: session.uid }].slice(-50) })
  await audit(session, 'ENQUIRY_STATUS_CHANGED', { enquiryId: id, status })
  refresh()
  return { success: true, status }
}

export async function addEnquiryNote(id, text) {
  const { fail, session, gymId } = await ctx()
  if (fail) return fail
  const clean = String(text || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1000)
  if (!clean) return { error: 'Write a note first.' }
  const e = await enq.getEnquiry(gymId, id)
  if (!e) return { error: 'Application not found.' }
  const n = await enq.addNote(gymId, id, clean, session.uid)
  await e.ref.update({ updatedAt: n.createdAt, noteCount: (e.noteCount || 0) + 1 })
  return plain({ success: true, note: { id: n.id, text: n.text, createdAt: n.createdAt } })
}

/** Claim the application for conversion so two clicks cannot create two members. */
async function claim(gymId, id) {
  const ref = adminDb.collection('website_enquiries').doc(id)
  return adminDb.runTransaction(async (tx) => {
    const s = await tx.get(ref)
    if (!s.exists || s.data().gymId !== gymId) return { error: 'Application not found.' }
    const d = s.data()
    if (d.status === 'CONVERTED_TO_MEMBER' || d.memberId) return { error: 'This applicant is already a member.' }
    if (d.converting && Date.now() - Date.parse(d.converting) < 60_000) return { error: 'This application is already being converted. Please wait a moment.' }
    tx.update(ref, { converting: new Date().toISOString() })
    return { ok: true, data: d }
  })
}

async function markConverted(session, id, memberId, how) {
  const ref = adminDb.collection('website_enquiries').doc(id)
  const s = await ref.get()
  const t = new Date().toISOString()
  await ref.update({ status: 'CONVERTED_TO_MEMBER', memberId, converting: null, convertedAt: t, convertedBy: session.uid, updatedAt: t, statusHistory: [...(s.data().statusHistory || []), { status: 'CONVERTED_TO_MEMBER', at: t, by: session.uid }].slice(-50) })
  await audit(session, 'ENQUIRY_CONVERTED', { enquiryId: id, memberId, how })
  refresh()
  revalidatePath('/members')
}

/**
 * Create the member through the normal Add-member path (same validation,
 * capacity check, duplicate check, payment record and invite e-mail).
 * `details` are what the owner confirmed: plan, start date, amount paid, method, trainer.
 */
export async function convertEnquiry(id, details = {}) {
  const { fail, session, gymId } = await ctx()
  if (fail) return fail
  const c = await claim(gymId, id)
  if (c.error) return c
  const e = c.data
  const release = () => adminDb.collection('website_enquiries').doc(id).update({ converting: null }).catch(() => { })
  try {
    const res = await createMember({
      name: e.name, email: e.email || '', phone: e.phone, dob: e.dob || '',
      planId: details.planId || e.planId || '', startDate: details.startDate || e.startDate || '',
      amountPaid: details.amountPaid ?? 0, paymentMethod: details.paymentMethod || 'Cash',
      trainer_id: details.trainer_id || '', noFixedSchedule: true,
      membershipStatus: details.pending === true ? 'Pending' : 'Active',
    })
    if (!res?.success) { await release(); return { error: res?.error || 'The member could not be created.', errors: res?.errors } }
    await adminDb.collection('members').doc(res.id).update({ sourceSystem: 'website', websiteApplicationId: e.applicationId, websiteEnquiryId: id })
    await markConverted(session, id, res.id, 'created')
    return { success: true, memberId: res.id, inviteSent: !!res.inviteSent, inviteError: res.inviteError || null }
  } catch (err) {
    await release()
    console.error('enquiry conversion failed:', err.message)
    return { error: 'The member could not be created. Please try again.' }
  }
}

/** The applicant is already a member: link the application to that record instead of duplicating. */
export async function linkEnquiryToMember(id, memberId) {
  const { fail, session, gymId } = await ctx()
  if (fail) return fail
  if (!/^[A-Za-z0-9]{10,40}$/.test(String(memberId || ''))) return { error: 'Member not found.' }
  const m = await adminDb.collection('members').doc(memberId).get()
  if (!m.exists || m.data().gymId !== gymId) return { error: 'Member not found.' }
  const c = await claim(gymId, id)
  if (c.error) return c
  await markConverted(session, id, memberId, 'linked')
  return { success: true, memberId }
}
