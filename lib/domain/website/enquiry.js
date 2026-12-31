import { normalizePhone } from '../phone.js'

// Applications sent from a gym's public website (pure; no database).

export const ENQUIRY_STATUSES = ['PENDING_REVIEW', 'CONTACTED', 'APPROVED', 'REJECTED', 'PAYMENT_PENDING', 'PAID', 'CONVERTED_TO_MEMBER']
export const STATUS_LABEL = {
  PENDING_REVIEW: 'New', CONTACTED: 'Contacted', APPROVED: 'Approved', REJECTED: 'Rejected',
  PAYMENT_PENDING: 'Payment pending', PAID: 'Paid', CONVERTED_TO_MEMBER: 'Member',
}
// The owner may move an application to these by hand; CONVERTED_TO_MEMBER is only set by the conversion itself.
export const MANUAL_STATUSES = ENQUIRY_STATUSES.filter(s => s !== 'CONVERTED_TO_MEMBER')
export const ENQUIRY_TYPES = { join: 'Membership application', visit: 'Visit request', contact: 'Message' }

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/**
 * Validates a public submission. Returns { enquiry } or { error, field }.
 * `plans` are the gym's real plans; `todayKey` is the gym's local date.
 */
export function validateEnquiry(input = {}, { plans = [], requireDob = false, todayKey } = {}) {
  const type = Object.keys(ENQUIRY_TYPES).includes(input.type) ? input.type : 'join'
  const name = clip(input.name, 80)
  if (name.length < 2) return { error: 'Please enter your full name.', field: 'name' }
  const phone = normalizePhone(input.phone)
  if (!phone) return { error: 'Please enter a valid phone number.', field: 'phone' }
  const email = clip(input.email, 120).toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'Please enter a valid e-mail address.', field: 'email' }
  if (type === 'join' && !email) return { error: 'Please enter your e-mail so the gym can send your login.', field: 'email' }
  let dob = null
  if (input.dob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dob) || (todayKey && input.dob >= todayKey) || input.dob < '1900-01-01') return { error: 'Please enter a valid date of birth.', field: 'dob' }
    dob = input.dob
  } else if (requireDob && type === 'join') return { error: 'Please enter your date of birth.', field: 'dob' }
  let plan = null
  if (input.planId) {
    plan = plans.find(p => p.id === input.planId) || null
    if (!plan) return { error: 'Please choose one of the listed plans.', field: 'planId' }
  }
  let startDate = null
  if (input.startDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || (todayKey && input.startDate < todayKey)) return { error: 'Please choose a start date from today onwards.', field: 'startDate' }
    startDate = input.startDate
  }
  const message = String(input.message ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1000)
  if (type === 'contact' && message.length < 2) return { error: 'Please write your message.', field: 'message' }
  if (input.consent !== true) return { error: 'Please agree to the privacy terms to send your details.', field: 'consent' }
  return { enquiry: { type, name, phone, email: email || null, dob, planId: plan?.id || null, planName: plan?.name || null, planPrice: plan ? plan.price : null, startDate, message: message || null } }
}

/** Bot checks that need no third-party service: a hidden field and a minimum time on the form. */
export function looksLikeBot({ website, startedAt } = {}, nowMs = Date.now()) {
  if (website) return true
  const t = Number(startedAt)
  if (!Number.isFinite(t)) return true
  const age = nowMs - t
  return age < 2500 || age > 24 * 60 * 60 * 1000
}

/** Short, unambiguous application id, e.g. APP-7K3P9Q (no 0/O/1/I). */
export function applicationId(rand = Math.random) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += A[Math.floor(rand() * A.length)]
  return `APP-${s}`
}

export { normalizePhone }
