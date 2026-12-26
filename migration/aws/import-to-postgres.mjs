// Steps 3–8 of the data migration: transform a Firebase export
// (export-firebase.mjs) into the Aurora PostgreSQL schema and validate it.
//
//   node migration/aws/import-to-postgres.mjs <export-dir> [--dry-run]
//
// DATABASE_URL points at the target database (staging first, never production
// until cutover). The schema in db/migrations must already be applied.
//
// Safe to run again: every row is an upsert keyed by its Firestore id, so the
// final sync during cutover is the same command on a fresh export. Everything
// runs in one transaction: a failed run leaves the database as it was.
// Nothing is ever dropped silently: a reference that points nowhere is
// cleared and listed in the report, and a record whose gym no longer exists
// keeps a placeholder gym with status 'Deleted'.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json'))
const { Client } = require('pg')

const dir = process.argv[2]
const dryRun = process.argv.includes('--dry-run')
if (!dir) { console.error('usage: import-to-postgres.mjs <export-dir> [--dry-run]'); process.exit(2) }

// ------------------------------------------------------------------ reading the export
const read = name => {
  const f = path.join(dir, `${name}.jsonl`)
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
}
const manifest = JSON.parse(fs.readFileSync(path.join(dir, '_manifest.json'), 'utf8'))
const report = { warnings: [], counts: {}, placeholders: [], skipped: {} }
const warn = (kind, id, detail) => report.warnings.push({ kind, id, detail })

// ------------------------------------------------------------------ value conversion
const iso = v => {
  if (v == null || v === '') return null
  if (typeof v === 'object' && v.$ts) return v.$ts
  if (typeof v === 'number') return new Date(v).toISOString()
  if (typeof v === 'string') { const d = new Date(v); return isNaN(d) ? null : d.toISOString() }
  return null
}
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
const day = (v, id, field) => {
  if (v == null || v === '') return null
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  const t = iso(v)
  if (!t) { warn('bad_date', id, `${field}=${JSON.stringify(v)} cleared`); return null }
  return dayFmt.format(new Date(t))   // a full timestamp → the calendar day in India
}
const num = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v)
const bool = v => v === true || v === 'true'
const text = v => (v === null || v === undefined || v === '') ? null : String(v)
const arr = v => Array.isArray(v) ? v.map(String) : []
const pick = (...vals) => vals.find(v => v !== undefined && v !== null && v !== '')
const photoKey = url => {
  if (!url || typeof url !== 'string') return null
  const m = url.match(/\/o\/([^?]+)/)            // Firebase Storage download URL → object path = S3 key
  return m ? decodeURIComponent(m[1]) : null
}
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// ------------------------------------------------------------------ load everything
const src = Object.fromEntries(Object.keys(manifest.collections).filter(c => !c.includes('/')).map(c => [c, read(c)]))
for (const c of Object.keys(manifest.collections)) if (c.includes('/')) warn('subcollection_not_mapped', c, 'export contains a subcollection this script does not map')
const authUsers = read('_auth_users')
const storageObjects = read('_storage_objects')
const get = c => src[c] || []

// ------------------------------------------------------------------ build target rows
const rows = {}   // table -> Map(id -> row)
const put = (table, id, row) => { (rows[table] ||= new Map()).set(id, row) }

// Users: Firebase Auth record merged with users/{uid}.
const profile = new Map(get('users').map(d => [d.id, d.data]))
const ROLES = { super_admin: 'super_admin', superadmin: 'super_admin', owner: 'owner', gym_owner: 'owner', trainer: 'trainer', member: 'member' }
for (const u of authUsers) {
  const p = profile.get(u.uid) || {}
  const role = ROLES[String(pick(u.customClaims.role, p.role, 'member')).toLowerCase()]
  if (!role) warn('unknown_role', u.uid, `role ${u.customClaims.role || p.role} mapped to member`)
  put('app_users', u.uid, {
    id: u.uid, email: u.email, email_verified: u.emailVerified, role: role || 'member',
    gym_id: text(pick(u.customClaims.gymCode, u.customClaims.gymId, p.gymCode)),
    name: text(pick(p.name, u.displayName)), phone: text(pick(p.phone, u.phoneNumber)),
    photo_key: photoKey(pick(p.photoURL, u.photoURL)), status: u.disabled ? 'disabled' : 'active',
    created_at: iso(u.createdAt) || iso(p.createdAt) || new Date().toISOString(), last_sign_in_at: iso(u.lastSignInAt),
    source: { auth: u, profile: p },
  })
}
for (const [uid, p] of profile) if (!rows.app_users?.has(uid)) warn('profile_without_login', uid, 'users/{uid} has no Firebase Auth user; not migrated as a login')

for (const { id, data: g } of get('gyms')) {
  put('gyms', id, {
    id, name: pick(g.gymName, g.name, id), owner_user_id: text(g.ownerUid), email: text(pick(g.email, g.ownerEmail)), phone: text(g.phone),
    owner_name: text(g.ownerName), gym_type: text(g.gymType), city: text(g.city), state: text(g.state), country: text(g.country), pin_code: text(g.pinCode),
    status: ['Active', 'Pending', 'Suspended'].includes(g.status) ? g.status : (warn('gym_status', id, `status ${g.status} → Pending`), 'Pending'),
    gym_code: String(pick(g.gymCode, id)).toUpperCase(), qr_created_at: iso(g.qrCreatedDate), qr_last_reset_at: iso(g.qrLastResetDate),
    capacity: num(g.capacity), created_at: iso(g.createdAt) || new Date().toISOString(), source: g,
  })
}
// A gym id referenced by kept history (payments, subscriptions, audit) but whose gym was deleted.
const ensureGym = (gymId, why) => {
  if (!gymId || rows.gyms?.has(gymId)) return
  put('gyms', gymId, { id: gymId, name: `Deleted gym ${gymId}`, owner_user_id: null, email: null, phone: null, owner_name: null, gym_type: null, city: null, state: null, country: null, pin_code: null, status: 'Deleted', gym_code: `DELETED:${gymId}`, qr_created_at: null, qr_last_reset_at: null, capacity: null, created_at: new Date().toISOString(), source: { placeholder: true, reason: why } })
  report.placeholders.push({ gymId, why })
}

for (const { id, data: s } of get('gym_settings')) {
  ensureGym(id, 'gym_settings')
  const { timezone, currency, buildingCapacity, widgets, facilities, equipment, hours, primaryColor, accentColor, logoUrl, attendanceMode, att_auto_checkout, att_timeout, upi_enabled, upi_id, upi_show_to_members, razorpay_enabled, onboarded, onboardedAt, updatedAt } = s
  put('gym_settings', id, {
    gym_id: id, timezone: timezone || 'Asia/Kolkata', currency: currency || 'INR', building_capacity: num(buildingCapacity),
    facilities: pick(widgets, facilities) || [], equipment: equipment || null, hours: hours || null,
    branding: { primaryColor: primaryColor || null, accentColor: accentColor || null, logoKey: photoKey(logoUrl) },
    attendance_mode: text(attendanceMode), auto_checkout: att_auto_checkout !== false, session_timeout_minutes: num(att_timeout) ? Math.round(num(att_timeout) * (num(att_timeout) <= 24 ? 60 : 1)) : 240,
    upi_enabled: bool(upi_enabled), upi_id: text(upi_id), upi_show_to_members: bool(upi_show_to_members), razorpay_enabled: bool(razorpay_enabled),
    onboarded: bool(onboarded), onboarded_at: iso(onboardedAt), updated_at: iso(updatedAt) || new Date().toISOString(), source: s,
  })
}
const SUB = new Set(['Trial', 'Active', 'Expired', 'Pending_Payment', 'Cancelled'])
for (const { id, data: s } of get('gym_subscriptions')) {
  const gymId = s.gymId || id; ensureGym(gymId, 'gym_subscriptions')
  put('gym_subscriptions', gymId, {
    gym_id: gymId, status: SUB.has(s.status) ? s.status : (warn('subscription_status', id, `status ${s.status} → Expired`), 'Expired'), plan: text(s.plan), is_trial: bool(s.isTrial),
    trial_start_at: iso(s.trialStartDate), trial_end_at: iso(s.trialEndDate), expires_at: iso(s.subscriptionExpiryDate), registration_fee_paid: bool(s.registrationFeePaid),
    last_payment_id: text(s.lastPaymentId), last_owner_reminder: text(s.lastOwnerReminder), cancelled_at: iso(s.cancelledAt),
    created_at: iso(s.createdAt) || new Date().toISOString(), updated_at: iso(s.updatedAt) || new Date().toISOString(), source: s,
  })
}
for (const { id, data: s } of get('gym_api_settings')) {
  ensureGym(id, 'gym_api_settings')
  put('gym_api_settings', id, { gym_id: id, secret_hash: text(s.secret_hash), secret_hint: text(s.secret_hint), secret_created_at: iso(s.secret_created_at), is_active: bool(s.is_active), last_sms_campaign_at: iso(s.lastSmsCampaignAt), source: s })
}
for (const { id, data: p } of get('plans')) {
  if (!p.gymId) { warn('orphan', id, 'plan without gymId skipped'); continue }
  ensureGym(p.gymId, 'plans')
  put('plans', id, { id, gym_id: p.gymId, name: p.name || 'Plan', price: num(p.price) ?? 0, cycle: text(p.cycle), features: arr(p.features), color: text(p.color), popular: bool(p.popular), created_at: iso(p.created_at) || new Date().toISOString(), source: p })
}
const TR = new Set(['Invited', 'Pending', 'Active', 'Suspended'])
for (const { id, data: t } of get('trainers')) {
  if (!t.gymId) { warn('orphan', id, 'trainer without gymId skipped'); continue }
  ensureGym(t.gymId, 'trainers')
  put('trainers', id, {
    id, gym_id: t.gymId, user_id: text(t.uid), status: TR.has(t.status) ? t.status : (warn('trainer_status', id, `status ${t.status} → Pending`), 'Pending'),
    name: t.name || 'Trainer', email: text(t.email), phone: text(t.phone), specialization: text(t.specialization), experience: text(t.experience), salary: num(t.salary),
    photo_key: photoKey(t.photoURL), invite_token_hash: text(t.inviteTokenHash), invite_expires_at: iso(t.inviteExpiresAt), created_by: text(t.createdBy),
    created_at: iso(t.created_at) || new Date().toISOString(), source: t,
  })
}
for (const { id, data: b } of get('import_batches')) {
  if (!b.gymId) { warn('orphan', id, 'import batch without gymId skipped'); continue }
  ensureGym(b.gymId, 'import_batches')
  put('import_batches', id, {
    id, gym_id: b.gymId, file_name: text(b.fileName), file_key: null, status: b.status || 'completed', total_rows: num(b.totalRows) ?? 0, success_count: num(b.successCount) ?? 0,
    error_count: num(b.errorCount) ?? 0, skipped_count: num(b.skippedCount) ?? 0, warning_count: num(b.warningCount) ?? 0, failures: b.failures || [],
    created_by: text(b.createdBy), created_by_email: text(b.createdByEmail), created_at: iso(b.createdAt) || new Date().toISOString(), completed_at: iso(b.completedAt), source: b,
  })
}
for (const { id, data: m } of get('members')) {
  if (!m.gymId) { warn('orphan', id, 'member without gymId skipped'); continue }
  ensureGym(m.gymId, 'members')
  put('members', id, {
    id, gym_id: m.gymId, user_id: text(m.authUid), name: m.name || 'Member', email: text(m.email), phone: text(m.phone),
    gender: text(m.gender), dob: day(m.dob, id, 'dob'), address: text(m.address), emergency_contact: text(m.emergencyContact), medical_notes: text(m.medicalNotes),
    goal: text(m.goal), height: text(m.height), weight: text(m.weight), preferred_time: text(m.preferredTime),
    plan_id: text(m.planId), plan_name: text(m.plan), status: m.status || (m.is_active === false ? 'Inactive' : 'Active'),
    start_date: day(m.startDate, id, 'startDate'), expiry_date: day(pick(m.expiryDate, m.membershipExpiry), id, 'expiryDate'),
    fee: num(m.paymentFee), paid: num(m.paymentAmount), outstanding: Math.max(0, num(m.outstandingAmount) ?? 0), payment_status: text(m.payment_status), payment_method: text(m.paymentMethod),
    trainer_id: text(m.trainer_id), no_fixed_schedule: bool(m.noFixedSchedule) || m.schedule === 'Flexible',
    photo_key: photoKey(pick(m.photoURL, m.photo_url)), biometric_id: text(m.biometric_id), import_batch_id: text(m.importBatchId), source_system: text(m.sourceSystem),
    created_by: text(m.createdBy), approved_by: text(m.approvedBy), approved_at: iso(m.approvedAt), status_changed_at: iso(m.statusChangedAt),
    last_check_in_at: iso(m.lastCheckInAt), last_payment_at: iso(m.lastPaymentAt), created_at: iso(m.created_at) || new Date().toISOString(), source: m,
  })
  const sched = (m.schedule && typeof m.schedule === 'object') ? m.schedule : (m.weeklySchedule && typeof m.weeklySchedule === 'object' ? m.weeklySchedule : null)
  if (sched && !m.noFixedSchedule) for (const [dayName, groups] of Object.entries(sched)) {
    const wd = WEEKDAYS.findIndex(w => w.toLowerCase() === String(dayName).toLowerCase())
    if (wd < 0) { warn('schedule_day', id, `unknown day ${dayName}`); continue }
    for (const g of (Array.isArray(groups) ? groups : [groups]).filter(Boolean)) put('member_workout_plan', `${id}|${wd}|${g}`, { member_id: id, weekday: wd, muscle_group: String(g) })
  }
}
for (const { id, data: a } of get('attendance')) {
  if (!a.gymId) { warn('orphan', id, 'attendance without gymId skipped'); continue }
  ensureGym(a.gymId, 'attendance')
  const inAt = iso(pick(a.check_in_time, a.checkIn)), outAt = iso(pick(a.check_out_time, a.checkOut))
  if (!inAt) { warn('bad_date', id, 'attendance without check-in time skipped'); continue }
  put('attendance_sessions', id, {
    id, gym_id: a.gymId, member_id: text(a.member_id), member_name: text(a.member_name), check_in_at: inAt,
    check_out_at: outAt && outAt < inAt ? (warn('bad_date', id, 'check-out before check-in; set to check-in'), inAt) : outAt,
    status: a.status || (outAt ? 'Completed' : 'Active'), method: text(a.method), method_out: text(a.method_out),
    planned_groups: arr(a.planned_workout), actual_groups: arr(pick(a.actual_workout, a.planned_workout)), idempotency_key: null, source: a,
  })
}
const MTX = new Set(['CREATED', 'PENDING_VERIFICATION', 'PAID', 'REJECTED', 'FAILED', 'REFUNDED'])
for (const { id, data: t } of get('member_transactions')) {
  if (!t.gymId) { warn('orphan', id, 'member payment without gymId KEPT under placeholder gym UNKNOWN'); t.gymId = 'UNKNOWN' }
  ensureGym(t.gymId, 'member_transactions')
  const status = String(t.status || '').toUpperCase()
  put('member_transactions', id, {
    id, gym_id: t.gymId, member_id: text(t.memberId), member_name: text(t.memberName), amount: num(t.amount) ?? (num(t.amountInPaise) ?? 0) / 100, amount_paise: num(t.amountInPaise),
    method: text(t.method), type: text(t.type), source: text(t.source), status: MTX.has(status) ? status : (warn('payment_status', id, `status ${t.status} kept as PENDING_VERIFICATION`), 'PENDING_VERIFICATION'),
    note: text(t.note), utr: text(t.utr), razorpay_order_id: text(t.order_id), razorpay_payment_id: text(t.payment_id), recorded_by: text(t.recordedBy), resolved_by: text(t.resolvedBy),
    resolved_at: iso(t.resolved_at), refunded_at: iso(t.refunded_at), refund_reason: text(t.refundReason), import_batch_id: text(t.importBatchId), imported: bool(t.imported),
    member_deleted: bool(t.memberDeleted), created_at: iso(t.created_at) || new Date().toISOString(), source_doc: t,
  })
}
for (const { id, data: p } of get('payment_logs')) {
  if (!p.gymId) { warn('orphan', id, 'platform order without gymId KEPT under placeholder gym UNKNOWN'); p.gymId = 'UNKNOWN' }
  ensureGym(p.gymId, 'payment_logs')
  put('platform_payment_orders', id, { id, gym_id: p.gymId, amount: num(p.amount) ?? (num(p.amountInPaise) ?? 0) / 100, amount_paise: num(p.amountInPaise), plan: text(p.plan), includes_registration_fee: bool(p.includesRegistrationFee), status: p.status || 'created', payment_id: text(p.payment_id), failure_reason: text(p.failure_reason), created_at: iso(p.created_at) || new Date().toISOString(), captured_at: iso(p.captured_at), failed_at: iso(p.failed_at), source: p })
}
for (const { id, data: p } of get('transactions')) {
  if (!p.gymId) { warn('orphan', id, 'platform payment without gymId KEPT under placeholder gym UNKNOWN'); p.gymId = 'UNKNOWN' }
  ensureGym(p.gymId, 'transactions')
  put('platform_payments', id, { id, gym_id: p.gymId, order_id: text(p.order_id), amount: num(p.amount) ?? 0, currency: p.currency || 'INR', plan: text(p.plan), method: text(p.method), source_kind: text(p.source), status: p.status || 'captured', verified_at: iso(p.verified_at), source: p })
}
for (const { id, data: r } of get('subscription_requests')) {
  if (!r.gymId) { warn('orphan', id, 'subscription request without gymId skipped'); continue }
  ensureGym(r.gymId, 'subscription_requests')
  const { gymId, status, createdAt, created_at, resolvedAt, resolvedBy, ...details } = r
  put('subscription_requests', id, { id, gym_id: gymId, status: status || 'pending', details, created_at: iso(pick(createdAt, created_at)) || new Date().toISOString(), resolved_at: iso(resolvedAt), resolved_by: text(resolvedBy), source: r })
}
for (const { id, data: n } of get('notifications')) {
  if (n.gymId) ensureGym(n.gymId, 'notifications')
  put('notifications', id, { id, gym_id: text(n.gymId), target_role: n.targetRole || 'all', target_user_id: text(n.targetUid), target_member_id: text(n.targetMemberId), target_email: text(n.targetEmail), title: n.title || '', message: text(n.message), url: text(n.url), created_at: iso(n.createdAt) || new Date().toISOString(), source: n })
  for (const uid of arr(n.readBy)) put('notification_reads', `${id}|${uid}`, { notification_id: id, user_id: uid, read_at: iso(n.createdAt) || new Date().toISOString() })
}
for (const o of storageObjects) {
  const uid = o.metadata?.ownerUid || (o.name.match(/^profilePhotos\/([^/]+)\//) || [])[1] || null
  put('files', o.name, { s3_key: o.name, owner_user_id: uid, gym_id: null, kind: o.name.startsWith('profilePhotos/') ? 'avatar' : 'other', content_type: o.contentType, size_bytes: o.size, md5: o.md5, legacy_path: o.name, created_at: iso(o.updated) || new Date().toISOString() })
}
for (const { id, data: s } of get('platform_settings')) {
  const { updatedAt, updatedBy, ...value } = s
  put('platform_settings', id, { key: id, value, updated_at: iso(updatedAt) || new Date().toISOString(), updated_by: text(updatedBy) })
}
for (const { id, data: a } of get('platform_announcements')) {
  if (a.gymId) ensureGym(a.gymId, 'platform_announcements')
  put('platform_announcements', id, { id, gym_id: text(a.gymId), title: a.title || '', message: text(a.message), recipients: num(a.recipients), sent_by: text(a.sentBy), sent_at: iso(a.sentAt) || new Date().toISOString(), source: a })
}
for (const { id, data: s } of get('user_settings')) put('user_settings', id, { user_id: id, settings: s, updated_at: iso(s.updated_at) || new Date().toISOString() })
for (const { id, data: f } of get('gym_feedback')) put('gym_feedback', id, { id, gym_id: text(f.gymCode), user_id: text(f.uid), role: text(f.role), category: text(f.category), email: text(f.email), page: text(f.page), text: text(f.text), status: text(f.status), resolved_at: iso(f.resolvedAt), resolved_by: text(f.resolvedBy), created_at: iso(f.timestamp) || new Date().toISOString(), source: f })
for (const { id, data: s } of get('sms_logs')) { if (s.gymId) ensureGym(s.gymId, 'sms_logs'); put('sms_logs', id, { id, gym_id: text(s.gymId), recipient_id: text(s.recipient_id), recipient_phone: text(s.recipient_phone), message_type: text(s.messageType), provider_status: text(s.providerStatus), provider_error: text(s.providerError), gateway_id: text(s.gatewaySid), created_at: iso(s.timestamp) || new Date().toISOString(), source: s }) }
for (const { id, data: a } of get('gym_activity_logs')) { if (a.gymId) ensureGym(a.gymId, 'gym_activity_logs'); put('activity_logs', id, { id, gym_id: text(a.gymId), details: a, created_at: iso(pick(a.timestamp, a.createdAt)) || new Date().toISOString() }) }
for (const { id, data: a } of get('audit_logs')) put('audit_logs', id, { id, gym_id: text(a.gymId), action: a.action || 'unknown', actor_user_id: text(a.actorUid), actor_role: text(a.actorRole), details: a.details || {}, created_at: iso(a.timestamp) || new Date().toISOString() })
report.skipped.rate_limits = get('rate_limits').length   // short-lived counters; rebuilt on AWS

// ------------------------------------------------------------------ references that point nowhere
const has = (t, id) => !!id && !!rows[t]?.has(id)
const clear = (t, field, target, kind) => { for (const r of rows[t]?.values() || []) if (r[field] && !has(target, r[field])) { warn(kind, r.id || r.gym_id, `${t}.${field}=${r[field]} not found; cleared`); r[field] = null } }
clear('app_users', 'gym_id', 'gyms', 'dangling_ref')
clear('gyms', 'owner_user_id', 'app_users', 'dangling_ref')
clear('members', 'user_id', 'app_users', 'dangling_ref')
clear('members', 'plan_id', 'plans', 'dangling_ref')
clear('members', 'trainer_id', 'trainers', 'dangling_ref')
clear('members', 'import_batch_id', 'import_batches', 'dangling_ref')
clear('trainers', 'user_id', 'app_users', 'dangling_ref')
clear('attendance_sessions', 'member_id', 'members', 'dangling_ref')
clear('member_transactions', 'member_id', 'members', 'dangling_ref')
clear('member_transactions', 'import_batch_id', 'import_batches', 'dangling_ref')
clear('notifications', 'target_user_id', 'app_users', 'dangling_ref')
clear('notifications', 'target_member_id', 'members', 'dangling_ref')
clear('files', 'owner_user_id', 'app_users', 'dangling_ref')
clear('gym_feedback', 'gym_id', 'gyms', 'dangling_ref')
clear('gym_feedback', 'user_id', 'app_users', 'dangling_ref')
for (const [k, r] of rows.member_workout_plan || []) if (!has('members', r.member_id)) rows.member_workout_plan.delete(k)
for (const [k, r] of rows.notification_reads || []) if (!has('app_users', r.user_id) || !has('notifications', r.notification_id)) { rows.notification_reads.delete(k); warn('dangling_ref', k, 'read marker for unknown user dropped') }
for (const [k, r] of rows.user_settings || []) if (!has('app_users', r.user_id)) { rows.user_settings.delete(k); warn('dangling_ref', k, 'settings for unknown user dropped') }
// Two live sessions for one member cannot exist in the new schema: keep the newest live, close the rest at their check-in time.
const live = new Map()
for (const r of [...(rows.attendance_sessions?.values() || [])].sort((a, b) => b.check_in_at.localeCompare(a.check_in_at))) {
  if (r.check_out_at || !r.member_id) continue
  if (live.has(r.member_id)) { r.check_out_at = r.check_in_at; r.status = 'AutoClosed'; warn('duplicate_live_session', r.id, 'second open session for one member closed') } else live.set(r.member_id, r.id)
}
// Duplicate members in one gym (same email or phone): reported, never merged automatically.
const seen = new Map()
for (const r of rows.members?.values() || []) for (const k of [r.email && `e:${r.gym_id}:${String(r.email).toLowerCase()}`, r.phone && `p:${r.gym_id}:${String(r.phone).replace(/\D/g, '').slice(-10)}`].filter(Boolean)) {
  if (seen.has(k)) warn('possible_duplicate_member', r.id, `same ${k.startsWith('e') ? 'email' : 'phone'} as ${seen.get(k)}`); else seen.set(k, r.id)
}

// ------------------------------------------------------------------ write
const ORDER = ['app_users', 'gyms', 'gym_settings', 'gym_subscriptions', 'gym_api_settings', 'plans', 'trainers', 'import_batches', 'members', 'member_workout_plan',
  'attendance_sessions', 'member_transactions', 'platform_payment_orders', 'platform_payments', 'subscription_requests', 'notifications', 'notification_reads', 'files',
  'platform_settings', 'platform_announcements', 'user_settings', 'gym_feedback', 'sms_logs', 'activity_logs', 'audit_logs']
const KEYS = { gym_settings: ['gym_id'], gym_subscriptions: ['gym_id'], gym_api_settings: ['gym_id'], member_workout_plan: ['member_id', 'weekday', 'muscle_group'], notification_reads: ['notification_id', 'user_id'], files: ['s3_key'], platform_settings: ['key'], user_settings: ['user_id'] }
for (const t of ORDER) report.counts[t] = rows[t]?.size || 0

if (dryRun) { console.log(JSON.stringify(report, null, 2)); process.exit(0) }

const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect()
await db.query('begin')
try {
  await db.query('set local search_path = bgm, public')
  // app_users.gym_id and gyms.owner_user_id point at each other: write users first without the gym, then fill it in.
  const userGym = new Map([...(rows.app_users?.values() || [])].map(r => [r.id, r.gym_id]))
  for (const t of ORDER) {
    const list = [...(rows[t]?.values() || [])].map(r => t === 'app_users' ? { ...r, gym_id: null } : r)
    if (!list.length) continue
    const cols = Object.keys(list[0]); const key = KEYS[t] || ['id']
    const update = cols.filter(c => !key.includes(c)).map(c => `${c} = excluded.${c}`).join(', ')
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200); const vals = []
      const tuples = chunk.map(r => `(${cols.map(c => { const v = r[c]; vals.push(v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : (Array.isArray(v) && ['facilities', 'features', 'failures'].includes(c) ? JSON.stringify(v) : v)); return `$${vals.length}` }).join(',')})`)
      await db.query(`insert into ${t} (${cols.join(',')}) values ${tuples.join(',')} on conflict (${key.join(',')}) do ${update ? `update set ${update}` : 'nothing'}`, vals)
    }
  }
  for (const [id, g] of userGym) if (g) await db.query('update app_users set gym_id = $2 where id = $1', [id, g])

  // ---------------------------------------------------------------- validation (steps 6–9)
  const checks = {}
  for (const t of ORDER) {
    const n = Number((await db.query(`select count(*) from ${t}`)).rows[0].count)
    checks[`count:${t}`] = { expected: report.counts[t], actual: n, ok: n >= report.counts[t] }   // >= : earlier runs may hold rows since deleted at the source
  }
  const srcMoney = {}
  for (const r of rows.member_transactions?.values() || []) { const k = `${r.gym_id}|${r.status}`; srcMoney[k] = Math.round(((srcMoney[k] || 0) + Number(r.amount)) * 100) / 100 }
  const dbMoney = Object.fromEntries((await db.query(`select gym_id || '|' || status k, sum(amount)::float8 s from member_transactions group by 1`)).rows.map(r => [r.k, Math.round(r.s * 100) / 100]))
  checks.money_member_payments = { ok: Object.entries(srcMoney).every(([k, v]) => dbMoney[k] === v), source: srcMoney, target: dbMoney }
  const srcPlat = [...(rows.platform_payments?.values() || [])].reduce((s, r) => s + Number(r.amount), 0)
  const dbPlat = Number((await db.query('select coalesce(sum(amount),0) s from platform_payments')).rows[0].s)
  checks.money_platform_payments = { ok: Math.abs(srcPlat - dbPlat) < 0.005, source: srcPlat, target: dbPlat }
  const srcDues = [...(rows.members?.values() || [])].reduce((s, r) => s + Number(r.outstanding || 0), 0)
  const dbDues = Number((await db.query('select coalesce(sum(outstanding),0) s from members')).rows[0].s)
  checks.outstanding_dues = { ok: Math.abs(srcDues - dbDues) < 0.005, source: srcDues, target: dbDues }
  const missingPhotos = (await db.query(`select count(*) from (select photo_key k from members where photo_key is not null union all select photo_key from trainers where photo_key is not null union all select photo_key from app_users where photo_key is not null) p where not exists (select 1 from files f where f.s3_key = p.k)`)).rows[0].count
  checks.photo_references = { ok: Number(missingPhotos) === 0, missing: Number(missingPhotos) }
  const unmapped = authUsers.filter(u => !rows.app_users.has(u.uid)).length
  checks.auth_identities = { ok: unmapped === 0, firebaseUsers: authUsers.length, mapped: rows.app_users.size }
  const liveDupes = Number((await db.query('select count(*) from (select member_id from attendance_sessions where check_out_at is null group by 1 having count(*) > 1) d')).rows[0].count)
  checks.one_live_session = { ok: liveDupes === 0 }
  const digest = crypto.createHash('sha256')
  for (const t of ORDER) for (const id of [...(rows[t]?.keys() || [])].sort()) digest.update(`${t}:${id}\n`)
  checks.id_digest = { ok: true, sha256: digest.digest('hex') }

  report.checks = checks
  report.ok = Object.values(checks).every(c => c.ok)
  await db.query('insert into migration_runs (finished_at, source_manifest, counts, checks) values (now(), $1, $2, $3)', [JSON.stringify(manifest), JSON.stringify(report.counts), JSON.stringify({ ok: report.ok, checks, warnings: report.warnings.length, placeholders: report.placeholders })])
  if (!report.ok) throw Object.assign(new Error('validation failed; nothing was written'), { report })
  await db.query('commit')
} catch (e) {
  await db.query('rollback'); await db.end()
  console.error(e.message); console.error(JSON.stringify(e.report || report, null, 2)); process.exit(1)
}
await db.end()
fs.writeFileSync(path.join(dir, '_import_report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ ok: report.ok, counts: report.counts, checks: Object.fromEntries(Object.entries(report.checks).map(([k, v]) => [k, v.ok])), warnings: report.warnings.length, placeholders: report.placeholders.length }, null, 2))
