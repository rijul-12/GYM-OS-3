// BGM Progress storage. This is the only file that knows where progress data
// lives (Cloud Firestore today). Everything else talks to these functions,
// so moving to Aurora PostgreSQL means rewriting this file only; the matching
// tables are described in BGM_AWS_DATABASE_SCHEMA.md.
//
// Collections: workout_sessions, personal_records, progress_achievements,
// progress_prefs, exercises (global and member custom), exercise_overrides.
import { adminDb } from '@/lib/firebase/server'
import { computeRecords, achievementHistory } from '@/lib/domain/progress/engine'
import { BUILTIN, BUILTIN_BY_ID } from '@/lib/domain/progress/library'

const SESSIONS = 'workout_sessions'
const RECORDS = 'personal_records'
const ACHIEVEMENTS = 'progress_achievements'
const PREFS = 'progress_prefs'
const EXERCISES = 'exercises'
const OVERRIDES = 'exercise_overrides'
const MAX_SESSIONS = 3000

export const DEFAULT_PREFS = { units: { weight: 'kg', distance: 'km' }, shareWithTrainer: false }

const recordId = (memberId, exerciseId) => `${memberId}__${exerciseId}`
const rowOf = (d) => ({ id: d.id, ...d.data() })
const byDateDesc = (a, b) => (a.date === b.date ? String(b.createdAt || '').localeCompare(String(a.createdAt || '')) : b.date.localeCompare(a.date))

// ------------------------------------------------------------------ prefs

export async function getPrefs(memberId) {
  const snap = await adminDb.collection(PREFS).doc(memberId).get()
  const d = snap.exists ? snap.data() : {}
  return {
    units: { weight: d.units?.weight === 'lb' ? 'lb' : 'kg', distance: d.units?.distance === 'mi' ? 'mi' : 'km' },
    shareWithTrainer: d.shareWithTrainer === true,
  }
}

export async function setPrefs(memberId, gymId, patch) {
  await adminDb.collection(PREFS).doc(memberId).set({ ...patch, memberId, gymId, updatedAt: new Date().toISOString() }, { merge: true })
  return getPrefs(memberId)
}

// ------------------------------------------------------------------ exercises

/** Every exercise this member may log: built-ins (minus hidden), global, and their own. */
export async function listExercises(memberId, gymId, { includeArchived = false } = {}) {
  const [overrides, global, mine] = await Promise.all([
    adminDb.collection(OVERRIDES).get(),
    adminDb.collection(EXERCISES).where('scope', '==', 'global').get(),
    memberId ? adminDb.collection(EXERCISES).where('memberId', '==', memberId).get() : Promise.resolve({ docs: [] }),
  ])
  const hidden = new Set(overrides.docs.filter(d => d.data().hidden).map(d => d.id))
  const out = BUILTIN.filter(e => includeArchived || !hidden.has(e.id)).map(e => ({ ...e, hidden: hidden.has(e.id) }))
  for (const d of global.docs) { const e = rowOf(d); if (includeArchived || !e.archived) out.push({ ...e, id: `global.${d.id}` }) }
  for (const d of mine.docs) { const e = rowOf(d); if (e.gymId === gymId && (includeArchived || !e.archived)) out.push({ ...e, id: `custom.${d.id}` }) }
  return out
}

/** Looks up one exercise the member may use (archived ones resolve, for old workouts). */
export async function getExercise(id, memberId, gymId) {
  if (typeof id !== 'string' || id.length > 120) return null
  if (BUILTIN_BY_ID.has(id)) return BUILTIN_BY_ID.get(id)
  const m = /^(global|custom)\.([A-Za-z0-9_-]{1,60})$/.exec(id)
  if (!m) return null
  const snap = await adminDb.collection(EXERCISES).doc(m[2]).get()
  if (!snap.exists) return null
  const e = snap.data()
  if (m[1] === 'global' && e.scope !== 'global') return null
  if (m[1] === 'custom' && (e.scope !== 'member' || e.memberId !== memberId || e.gymId !== gymId)) return null
  return { ...e, id }
}

export async function createExercise(data) {
  const ref = adminDb.collection(EXERCISES).doc()
  await ref.set({ ...data, archived: false, createdAt: new Date().toISOString() })
  return `${data.scope === 'global' ? 'global' : 'custom'}.${ref.id}`
}

export async function updateExerciseDoc(docId, patch) {
  await adminDb.collection(EXERCISES).doc(docId).set({ ...patch, updatedAt: new Date().toISOString() }, { merge: true })
}

export async function getExerciseDoc(docId) {
  const snap = await adminDb.collection(EXERCISES).doc(docId).get()
  return snap.exists ? snap.data() : null
}

export async function setBuiltinHidden(id, hidden, actorUid) {
  await adminDb.collection(OVERRIDES).doc(id).set({ hidden: !!hidden, updatedBy: actorUid, updatedAt: new Date().toISOString() }, { merge: true })
}

// ------------------------------------------------------------------ workouts

export async function listSessions(memberId, gymId) {
  const snap = await adminDb.collection(SESSIONS).where('memberId', '==', memberId).limit(MAX_SESSIONS).get()
  return snap.docs.map(rowOf).filter(s => s.gymId === gymId).sort(byDateDesc)
}

export async function getSessionDoc(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null
  const snap = await adminDb.collection(SESSIONS).doc(id).get()
  return snap.exists ? rowOf(snap) : null
}

export async function listRecords(memberId, gymId) {
  const snap = await adminDb.collection(RECORDS).where('memberId', '==', memberId).get()
  return snap.docs.map(rowOf).filter(r => r.gymId === gymId)
}

export async function listAchievements(memberId, gymId, { exerciseId } = {}) {
  const snap = await adminDb.collection(ACHIEVEMENTS).where('memberId', '==', memberId).get()
  return snap.docs.map(rowOf).filter(a => a.gymId === gymId && (!exerciseId || a.exerciseId === exerciseId))
    .sort((a, b) => (b.date === a.date ? String(b.createdAt).localeCompare(String(a.createdAt)) : b.date.localeCompare(a.date)))
}

/**
 * Creates, replaces or deletes one workout and brings personal bests back in
 * line, all in one transaction:
 *  - create: `requestId` is the document id, so a repeated save is a no-op;
 *  - update: `expectedVersion` must match, so two tabs can't overwrite each other;
 *  - delete: `workout` is null.
 * For every exercise touched (before or after), the current records and the
 * whole personal-best history are rebuilt from the member's saved workouts.
 * Bests that no longer hold are voided (kept, never erased); only bests set by
 * this workout are returned for the celebration.
 */
export async function commitWorkout({ memberId, gymId, sessionId, requestId, expectedVersion, workout }) {
  const now = new Date().toISOString()
  return adminDb.runTransaction(async (tx) => {
    const id = sessionId || requestId
    const ref = adminDb.collection(SESSIONS).doc(id)
    const existingSnap = await tx.get(ref)
    const existing = existingSnap.exists ? existingSnap.data() : null

    if (!sessionId) { // create
      if (existing) {
        if (existing.memberId !== memberId) return { error: 'This save could not be completed. Please try again.' }
        return { duplicate: true, id, version: existing.version, achievements: [] }
      }
    } else {
      if (!existing || existing.memberId !== memberId || existing.gymId !== gymId) return { error: 'Workout not found.' }
      if (Number(expectedVersion) !== Number(existing.version)) return { conflict: true, error: 'This workout was changed on another device. Reload to see the latest version.' }
    }

    const entriesBoth = [...(existing?.entries || []), ...(workout?.entries || [])]
    const touched = [...new Set(entriesBoth.map(e => e.exerciseId))]
    const meta = {}
    for (const e of entriesBoth) meta[e.exerciseId] = { type: e.exercise?.type, name: e.exercise?.name || e.exerciseId }

    const allSnap = await tx.get(adminDb.collection(SESSIONS).where('memberId', '==', memberId).limit(MAX_SESSIONS))
    const achSnap = await tx.get(adminDb.collection(ACHIEVEMENTS).where('memberId', '==', memberId))

    const others = allSnap.docs.filter(d => d.id !== id).map(rowOf).filter(s => s.gymId === gymId)
    const version = (existing?.version || 0) + 1
    const after = workout ? [...others, { ...workout, id, createdAt: existing?.createdAt || now }] : others
    const stored = new Map(achSnap.docs.filter(d => d.data().gymId === gymId).map(d => [d.id, d]))

    const celebrate = []
    for (const exId of touched) {
      const { type, name } = meta[exId]
      const recs = computeRecords(type, exId, after)
      const recRef = adminDb.collection(RECORDS).doc(recordId(memberId, exId))
      if (Object.keys(recs).length) tx.set(recRef, { memberId, gymId, exerciseId: exId, exerciseName: name, type, records: recs, updatedAt: now })
      else tx.delete(recRef)

      const history = achievementHistory(type, exId, after)
      const keep = new Set()
      for (const { key, ...a } of history) {
        keep.add(key)
        const prev = stored.get(key)?.data()
        const doc = { memberId, gymId, exerciseId: exId, exerciseName: name, type, ...a, voided: false, createdAt: prev?.createdAt || now, updatedAt: now }
        tx.set(adminDb.collection(ACHIEVEMENTS).doc(key), doc)
        if (a.sessionId === id && (!prev || prev.voided)) celebrate.push({ id: key, ...doc })
      }
      for (const [key, d] of stored) {
        const a = d.data()
        if (a.exerciseId === exId && !keep.has(key) && !a.voided) tx.update(d.ref, { voided: true, voidedAt: now })
      }
    }

    if (workout) tx.set(ref, { ...workout, memberId, gymId, exerciseIds: [...new Set(workout.entries.map(e => e.exerciseId))], requestId: existing?.requestId || requestId || id, version, createdAt: existing?.createdAt || now, updatedAt: now })
    else tx.delete(ref)
    return { id, version: workout ? version : null, achievements: celebrate }
  })
}

// ------------------------------------------------------------------ deletion

export const PROGRESS_MEMBER_COLLECTIONS = [SESSIONS, RECORDS, ACHIEVEMENTS]
export const PROGRESS_COLLECTIONS = { SESSIONS, RECORDS, ACHIEVEMENTS, PREFS, EXERCISES }
