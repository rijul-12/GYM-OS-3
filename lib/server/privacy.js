// Privacy Mode (owner only). The chosen mode lives in a signed, httpOnly cookie
// tied to the owner's uid and gym, with an expiry. Pages and actions ask
// getPrivacy() and REMOVE hidden values on the server, so they never reach the
// browser (page source, chart data, tooltips). It can only hide: it never
// grants access to anything.
import crypto from 'crypto'
import { cookies } from 'next/headers'
import { adminDb } from '@/lib/firebase/server'
import { CATEGORY_KEYS, DEFAULT_PRIVACY_PREFS, PRIVACY_MINUTES, MASK_MONEY } from '@/lib/domain/privacy'

export const PRIVACY_COOKIE = 'bgm_view'
const NORMAL = Object.freeze({ mode: 'normal', active: false, hide: Object.freeze([]), until: null })

function key() {
    const base = process.env.PAYMENT_KEYS_SECRET || process.env.CRON_SECRET || process.env.FIREBASE_PRIVATE_KEY || process.env.FIREBASE_WEBHOOK_SECRET || ''
    return base ? crypto.createHash('sha256').update(`bgm-privacy-v1:${base}`).digest() : null
}
const b64 = (s) => Buffer.from(s).toString('base64url')
const mac = (k, body) => crypto.createHmac('sha256', k).update(body).digest('base64url')

export function encodePrivacy(payload) {
    const k = key(); if (!k) return null
    const body = b64(JSON.stringify(payload))
    return `${body}.${mac(k, body)}`
}

export function decodePrivacy(raw, session, now = Date.now()) {
    const k = key()
    if (!k || !raw || !session || session.role !== 'owner') return NORMAL
    const [body, sig] = String(raw).split('.')
    if (!body || !sig) return NORMAL
    const expect = mac(k, body)
    if (expect.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(sig))) return NORMAL
    let p
    try { p = JSON.parse(Buffer.from(body, 'base64url').toString()) } catch { return NORMAL }
    if (p.u !== session.uid || p.g !== session.gymId || !['presentation', 'strict'].includes(p.m) || !(Number(p.x) > now)) return NORMAL
    const hide = (Array.isArray(p.h) ? p.h : []).filter(c => CATEGORY_KEYS.includes(c))
    return { mode: p.m, active: true, hide, until: new Date(Number(p.x)).toISOString() }
}

/** The current owner's privacy state; Normal for everyone else. */
export async function getPrivacy(session) {
    if (!session || session.role !== 'owner') return NORMAL
    let raw
    try { raw = (await cookies()).get(PRIVACY_COOKIE)?.value } catch { return NORMAL }
    return decodePrivacy(raw, session)
}

export const hides = (p, cat) => !!p?.active && p.hide.includes(cat)

export function cleanPrefs(input = {}) {
    const list = (v, d) => Array.isArray(v) ? [...new Set(v.filter(c => CATEGORY_KEYS.includes(c)))] : d
    const minutes = PRIVACY_MINUTES.includes(Number(input.minutes)) ? Number(input.minutes) : DEFAULT_PRIVACY_PREFS.minutes
    return { presentation: list(input.presentation, DEFAULT_PRIVACY_PREFS.presentation), strict: list(input.strict, DEFAULT_PRIVACY_PREFS.strict), minutes }
}

export async function loadPrefs(uid) {
    const d = adminDb ? (await adminDb.collection('users').doc(uid).get()).data() || {} : {}
    const p = d.privacy || {}
    return { ...cleanPrefs(p), pinSet: !!p.pinHash, _pin: p.pinHash ? { hash: p.pinHash, salt: p.pinSalt } : null }
}

export function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
    return { salt, hash: crypto.scryptSync(String(pin), salt, 32).toString('hex') }
}
export function checkPin(pin, stored) {
    if (!stored?.hash || !stored?.salt) return false
    const h = Buffer.from(hashPin(pin, stored.salt).hash, 'hex'), s = Buffer.from(stored.hash, 'hex')
    return h.length === s.length && crypto.timingSafeEqual(h, s)
}

// ---- What each screen loses ------------------------------------------------

export function redactDashboard(stats, p) {
    if (!p?.active) return stats
    const s = { ...stats, privacy: { mode: p.mode, hide: p.hide } }
    if (hides(p, 'finance')) { s.revenueMtdValue = MASKED; s.revenueMtd = MASKED; s.outstandingTotal = MASKED; s.subscription = null }
    if (hides(p, 'operations')) { s.insideCount = null; s.capacity = null; s.zones = []; s.dailyLine = []; s.weeklyLine = []; s.live = []; s.todayCheckins = null; s.todayUniqueMembers = null }
    return s
}

export function redactAnalytics(stats, p) {
    if (!p?.active) return stats
    const s = { ...stats, privacy: { mode: p.mode, hide: p.hide } }
    if (hides(p, 'finance')) { s.revenue = null; s.members = { ...s.members, outstandingTotal: null, membersWithDues: null } }
    if (hides(p, 'growth')) { s.members = { ...s.members, growth: null }; s.plans = null }
    if (hides(p, 'operations')) { s.attendance = null; s.demand = null; s.trainers = null }
    return s
}

const CONTACT_FIELDS = ['phone', 'email', 'dob', 'emergencyContact', 'emergency_contact', 'address', 'notes', 'medicalNotes', 'medical_notes', 'whatsapp']
const MONEY_FIELDS = ['outstandingAmount', 'paymentFee', 'paymentAmount', 'amountPaid', 'payment_status', 'paymentMethod', 'payment_method', 'lastPaymentDate', 'salary']
export const MASKED = MASK_MONEY

/** A member, trainer or applicant row with the hidden fields removed. */
export function redactPerson(row, p) {
    if (!p?.active || !row) return row
    const r = { ...row }
    if (hides(p, 'contacts')) for (const f of CONTACT_FIELDS) if (f in r && r[f] !== null && r[f] !== '') r[f] = MASKED
    if (hides(p, 'finance')) for (const f of MONEY_FIELDS) if (f in r) r[f] = MASKED
    if (hides(p, 'operations')) { if ('attendance' in r) r.attendance = []; if ('activeSession' in r) r.activeSession = null }
    return r
}

/** A website enquiry (and its detail view) without contacts / money. */
export function redactEnquiry(e, p) {
    if (!p?.active || !e) return e
    const r = { ...e }
    if (hides(p, 'contacts')) for (const f of ['phone', 'email', 'dob', 'age', 'message', 'whatsapp']) if (f in r && r[f] !== null && r[f] !== '') r[f] = MASKED
    return r
}

// Payment settings shown to the owner (UPI ID, bank, link, own QR).
export const PAYMENT_SETTING_KEYS = ['upi_id', 'upi_enabled', 'upi_show_to_members', 'razorpay_enabled', 'bank_enabled', 'bank_account_name', 'bank_name', 'bank_account_number', 'bank_ifsc', 'paylink_enabled', 'paylink_url', 'payment_qr', 'qr_enabled']
export function redactOwnerSettings(view, p) {
    if (!hides(p, 'finance') || !view) return view
    const r = { ...view }
    for (const k of Object.keys(r)) if (PAYMENT_SETTING_KEYS.includes(k) || k.startsWith('bank_') || k.startsWith('upi_') || k.startsWith('paylink_') || k.startsWith('memberFee')) delete r[k]
    r.privacyHidesPayments = true
    return r
}

const MONEY_RE = /(₹|Rs\.?|INR)\s?[0-9][0-9,]*(\.[0-9]+)?/gi
export const maskMoneyText = (s) => typeof s === 'string' ? s.replace(MONEY_RE, '₹••••••') : s

/** Edits made while Privacy Mode is on must never write back a hidden (masked / empty) value. */
export function stripHiddenUpdates(updates, p) {
    if (!p?.active || !updates || typeof updates !== 'object') return updates
    const r = { ...updates }
    if (hides(p, 'contacts')) for (const f of CONTACT_FIELDS) delete r[f]
    if (hides(p, 'finance')) for (const f of MONEY_FIELDS) delete r[f]
    return r
}
export const FINANCE_BLOCKED = { error: 'Exit Privacy Mode to record or change payments.' }
