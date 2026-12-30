// Built-in error tracking (server only). Each distinct error is one document in
// `error_groups/{fingerprint}` with a count, first/last seen and one scrubbed
// sample; `error_daily/{YYYY-MM-DD}` keeps a per-day total. Messages and
// stacks are scrubbed of e-mails, long numbers and ids before storage, and
// only the role and gym of the signed-in user are kept, never who they are.
// Recording never throws: a failure here must not break the request.
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase/server'
import { scrub, fingerprint, isNoise } from '@/lib/error-fingerprint'

const SOURCES = new Set(['client', 'server', 'boundary'])

export async function recordError(input = {}) {
  try {
    if (!adminDb) return null
    const source = SOURCES.has(input.source) ? input.source : 'client'
    const message = scrub(input.message || 'Unknown error', 500)
    const stack = scrub(input.stack || '', 3000)
    if (isNoise({ message, stack })) return null
    const fp = fingerprint({ source, message, stack })
    const now = new Date().toISOString()
    const day = now.slice(0, 10)
    const path = String(input.path || '').split('?')[0].replace(/\/[A-Za-z0-9_-]{16,}(?=\/|$)/g, '/<id>').slice(0, 200)
    const ref = adminDb.collection('error_groups').doc(fp)
    await adminDb.runTransaction(async (t) => {
      const snap = await t.get(ref)
      const base = {
        source, message, lastSeen: now, lastPath: path || null,
        lastDigest: input.digest ? String(input.digest).slice(0, 40) : null,
        lastBrowser: input.userAgent ? scrub(input.userAgent, 160) : null,
        sampleStack: stack || null,
        count: FieldValue.increment(1),
        resolved: false, // a new occurrence reopens a resolved error
      }
      if (input.role) base.roles = FieldValue.arrayUnion(String(input.role).slice(0, 20))
      if (input.gymId) base.gyms = FieldValue.arrayUnion(String(input.gymId).slice(0, 40))
      if (!snap.exists) base.firstSeen = now
      else if (snap.data().resolved) base.reopenedAt = now
      t.set(ref, base, { merge: true })
    })
    await adminDb.collection('error_daily').doc(day).set({ day, count: FieldValue.increment(1), [source]: FieldValue.increment(1) }, { merge: true })
    return fp
  } catch (e) {
    console.warn('error tracker could not record:', e?.code || e?.message)
    return null
  }
}

/** Errors recorded in the last `days` days (from the daily counters). */
export async function recentErrorCount(days = 1) {
  if (!adminDb) return null
  try {
    const keys = Array.from({ length: days + 1 }, (_, i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10))
    const snaps = await adminDb.getAll(...keys.map(k => adminDb.collection('error_daily').doc(k)))
    return snaps.reduce((n, s) => n + (s.exists ? s.data().count || 0 : 0), 0)
  } catch { return null }
}
