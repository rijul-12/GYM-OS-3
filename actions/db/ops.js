'use server'
// Super Admin: feature flags and the error tracker.
import { revalidatePath } from 'next/cache'
import { adminDb } from '@/lib/firebase/server'
import { authorize, audit, UNAUTHORIZED, NO_DB, plain } from '@/lib/server/session'
import { FLAGS, normalizeFlag, MODES } from '@/lib/feature-flags'
import { getStoredFlags, clearFlagCache } from '@/lib/server/flags'

export async function getFeatureFlags() {
  const session = await authorize('super_admin')
  if (!session) return null
  const stored = await getStoredFlags({ fresh: true })
  return Object.entries(FLAGS).map(([key, f]) => ({ key, label: f.label, description: f.description, ...normalizeFlag(key, stored[key]) }))
}

export async function setFeatureFlag(key, mode, gyms = []) {
  const session = await authorize('super_admin')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  if (!FLAGS[key]) return { error: 'Unknown feature.' }
  if (!MODES.includes(mode)) return { error: 'Invalid setting.' }
  const value = normalizeFlag(key, { mode, gyms: Array.isArray(gyms) ? gyms : String(gyms || '').split(/[\s,]+/) })
  if (value.mode === 'some') {
    if (value.gyms.length === 0) return { error: 'Add at least one gym code, or choose On or Off.' }
    const snaps = await adminDb.getAll(...value.gyms.map(g => adminDb.collection('gyms').doc(g)))
    const unknown = value.gyms.filter((g, i) => !snaps[i].exists)
    if (unknown.length) return { error: `Unknown gym code${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}` }
  } else value.gyms = []
  await adminDb.collection('platform_settings').doc('feature_flags').set({ flags: { [key]: { ...value, updatedAt: new Date().toISOString(), updatedBy: session.uid } } }, { merge: true })
  clearFlagCache()
  await audit(session, 'FEATURE_FLAG_CHANGED', { key, mode: value.mode, gyms: value.gyms.length })
  revalidatePath('/super-admin/flags')
  return { success: true, flag: { key, ...value } }
}

export async function getErrorGroups({ status = 'open' } = {}) {
  const session = await authorize('super_admin')
  if (!session || !adminDb) return null
  // Single-field order only (no composite index to set up); filtered here.
  const snap = await adminDb.collection('error_groups').orderBy('lastSeen', 'desc').limit(300).get()
  const wantResolved = status !== 'open'
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10))
  const daily = await adminDb.getAll(...days.map(d => adminDb.collection('error_daily').doc(d)))
  return plain({
    groups: snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => !!g.resolved === wantResolved).slice(0, 100),
    counts: { open: snap.docs.filter(d => !d.data().resolved).length, resolved: snap.docs.filter(d => !!d.data().resolved).length },
    daily: days.map((d, i) => ({ day: d, count: daily[i].exists ? daily[i].data().count || 0 : 0 })).reverse(),
  })
}

export async function setErrorResolved(id, resolved) {
  const session = await authorize('super_admin')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  if (typeof id !== 'string' || !/^[a-f0-9]{20}$/.test(id)) return { error: 'Not found.' }
  const ref = adminDb.collection('error_groups').doc(id)
  if (!(await ref.get()).exists) return { error: 'Not found.' }
  await ref.update({ resolved: !!resolved, resolvedAt: resolved ? new Date().toISOString() : null })
  revalidatePath('/super-admin/errors')
  return { success: true }
}
