'use server'

// BGM Progress server actions. Privacy is enforced here, on the server:
//  - members read and change only their own records (ids come from the session, never the client);
//  - owners have no access to workout logs at all;
//  - trainers get read-only access, only to assigned members who turned sharing on;
//  - the Super Admin manages the exercise library and never sees anyone's logs.
import { revalidatePath } from 'next/cache'
import { adminDb } from '@/lib/firebase/server'
import { authorize, getMemberForSession, getTrainerForSession, getGymContext, getGymScopedDoc, isMemberAssignedToTrainer, audit, plain, UNAUTHORIZED, NO_DB } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'
import { hit } from '@/lib/server/rate-limit'
import { dateKey, weekdayInTz } from '@/lib/domain/dates'
import { getPlannedWorkout } from '@/lib/domain/schedule'
import { normalizeWorkout, exerciseSeries, exerciseInsights, overviewStats, quickSummary, EXERCISE_TYPES, LOAD_MODES } from '@/lib/domain/progress/engine'
import { CATEGORY_IDS, CATEGORIES, EQUIPMENT, BUILTIN_BY_ID } from '@/lib/domain/progress/library'
import * as store from '@/lib/server/progress/store'

const OFF = Object.freeze({ error: 'BGM Progress is not available for your gym yet.' })

async function memberContext() {
  const session = await authorize('member')
  if (!session) return { fail: UNAUTHORIZED }
  if (!adminDb) return { fail: NO_DB }
  const member = await getMemberForSession()
  if (!member) return { fail: { error: 'Member profile not found.' } }
  if (!(await isEnabled('bgm_progress', session.gymId))) return { fail: OFF }
  const { tz } = await getGymContext(session.gymId)
  return { session, member, memberId: member.id, gymId: session.gymId, tz, todayKey: dateKey(new Date(), tz) }
}

const summary = (e) => ({ id: e.id, name: e.name, category: e.category, equipment: e.equipment, type: e.type, loadMode: e.loadMode || null, custom: e.scope === 'member', global: e.scope === 'global', primary: e.primary || [] })
const revalidate = () => { revalidatePath('/portal/progress', 'layout') }

/** Everything the logging screen needs in one round trip. */
export async function getProgressBootstrap() {
  const { fail, member, memberId, gymId, tz, todayKey } = await memberContext()
  if (fail) return fail
  const [prefs, exercises, sessions] = await Promise.all([store.getPrefs(memberId), store.listExercises(memberId, gymId), store.listSessions(memberId, gymId)])
  const planned = getPlannedWorkout(member.data, weekdayInTz(new Date(), tz))
  // Most recent sets per exercise, for "same as last time".
  const last = {}
  const recent = []
  for (const s of sessions) for (const e of s.entries || []) {
    if (!last[e.exerciseId]) { last[e.exerciseId] = { date: s.date, sets: e.sets }; recent.push(e.exerciseId) }
  }
  return plain({ prefs, todayKey, planned, exercises: exercises.map(summary), recent: recent.slice(0, 12), last, categories: CATEGORIES, equipment: EQUIPMENT })
}

export async function getQuickPbs() {
  const { fail, memberId, gymId, todayKey } = await memberContext()
  if (fail) return fail
  const [prefs, exercises, sessions] = await Promise.all([store.getPrefs(memberId), store.listExercises(memberId, gymId), store.listSessions(memberId, gymId)])
  const used = new Set(sessions.flatMap(s => s.exerciseIds || []))
  const items = exercises.filter(e => used.has(e.id)).map(e => {
    const q = quickSummary(e, sessions)
    return q && { exercise: summary(e), ...q }
  }).filter(Boolean).sort((a, b) => b.last.date.localeCompare(a.last.date))
  return plain({ prefs, todayKey, items, exercises: exercises.map(summary), categories: CATEGORIES })
}

export async function getProgressOverview() {
  const { fail, memberId, gymId, todayKey } = await memberContext()
  if (fail) return fail
  const [prefs, sessions, achievements] = await Promise.all([store.getPrefs(memberId), store.listSessions(memberId, gymId), store.listAchievements(memberId, gymId)])
  const stats = overviewStats(sessions, achievements, { todayKey })
  return plain({ prefs, todayKey, stats, recentWorkouts: sessions.slice(0, 5), recentBests: achievements.filter(a => !a.voided).slice(0, 6) })
}

export async function listWorkouts() {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const [prefs, sessions] = await Promise.all([store.getPrefs(memberId), store.listSessions(memberId, gymId)])
  return plain({ prefs, sessions })
}

export async function getWorkout(id) {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const s = await store.getSessionDoc(id)
  if (!s || s.memberId !== memberId || s.gymId !== gymId) return { error: 'Workout not found.' }
  return plain({ workout: s, prefs: await store.getPrefs(memberId) })
}

/** Create (no `id`) or edit (with `id` and `version`) a workout. */
export async function saveWorkout(input = {}) {
  const { fail, session, memberId, gymId, todayKey } = await memberContext()
  if (fail) return fail
  if (!(await hit('progress_save', session.uid, { limit: 60, windowSeconds: 600 })).ok) return { error: 'Too many saves in a short time. Please wait a moment.' }
  const editing = typeof input.id === 'string' && input.id
  const requestId = String(input.requestId || '')
  if (!editing && !/^[A-Za-z0-9_-]{12,64}$/.test(requestId)) return { error: 'Please reload the page and try again.' }
  const prefs = await store.getPrefs(memberId)
  const units = { weight: input.units?.weight === 'lb' ? 'lb' : input.units?.weight === 'kg' ? 'kg' : prefs.units.weight, distance: input.units?.distance === 'mi' ? 'mi' : input.units?.distance === 'km' ? 'km' : prefs.units.distance }
  const ids = [...new Set((Array.isArray(input.entries) ? input.entries : []).map(e => String(e?.exerciseId || '')))].slice(0, 40)
  const found = Object.fromEntries(await Promise.all(ids.map(async id => [id, await store.getExercise(id, memberId, gymId)])))
  const res = normalizeWorkout(input, { resolve: (id) => found[id] || null, units, todayKey })
  if (res.error) return { error: res.error }
  const out = await store.commitWorkout({ memberId, gymId, sessionId: editing || null, requestId, expectedVersion: input.version, workout: res.workout })
  if (out.error) return out
  revalidate()
  return plain({ success: true, ...out })
}

export async function deleteWorkout(id, version) {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const s = await store.getSessionDoc(id)
  if (!s || s.memberId !== memberId || s.gymId !== gymId) return { error: 'Workout not found.' }
  const out = await store.commitWorkout({ memberId, gymId, sessionId: id, expectedVersion: version ?? s.version, workout: null })
  if (out.error) return out
  revalidate()
  return { success: true }
}

export async function getExerciseDetail(id) {
  const { fail, memberId, gymId, todayKey } = await memberContext()
  if (fail) return fail
  const ex = await store.getExercise(String(id || ''), memberId, gymId)
  if (!ex) return { error: 'Exercise not found.' }
  const [prefs, sessions, records, achievements] = await Promise.all([store.getPrefs(memberId), store.listSessions(memberId, gymId), store.listRecords(memberId, gymId), store.listAchievements(memberId, gymId, { exerciseId: ex.id })])
  const series = exerciseSeries(ex.id, sessions)
  const valid = achievements.filter(a => !a.voided)
  return plain({
    exercise: ex, prefs, todayKey, series,
    records: records.find(r => r.exerciseId === ex.id)?.records || {},
    achievements: valid,
    insights: exerciseInsights(ex.type, series, { todayKey, units: prefs.units, achievements: valid, loadMode: ex.loadMode }),
  })
}

export async function getRecordsOverview() {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const [prefs, records, achievements] = await Promise.all([store.getPrefs(memberId), store.listRecords(memberId, gymId), store.listAchievements(memberId, gymId)])
  const loadMode = Object.fromEntries(records.map(r => [r.exerciseId, BUILTIN_BY_ID.get(r.exerciseId)?.loadMode || null]))
  return plain({ prefs, records: records.map(r => ({ ...r, category: BUILTIN_BY_ID.get(r.exerciseId)?.category || null, loadMode: loadMode[r.exerciseId] })), achievements: achievements.filter(a => !a.voided).slice(0, 50) })
}

export async function getExerciseLibrary() {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const exercises = await store.listExercises(memberId, gymId)
  return plain({ exercises: exercises.map(summary), categories: CATEGORIES, equipment: EQUIPMENT })
}

function cleanExercise(input = {}) {
  const name = String(input.name || '').replace(/\s+/g, ' ').trim()
  if (name.length < 2 || name.length > 60) return { error: 'Give the exercise a name of 2–60 characters.' }
  if (!CATEGORY_IDS.includes(input.category)) return { error: 'Choose a category.' }
  if (!EXERCISE_TYPES[input.type]) return { error: 'Choose how it is measured.' }
  const equipment = Object.keys(EQUIPMENT).includes(input.equipment) ? input.equipment : 'other'
  const loadMode = input.type === 'weight' ? (LOAD_MODES.includes(input.loadMode) ? input.loadMode : 'other') : null
  const lines = (v, n) => (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, n).map(x => x.slice(0, 200))
  return { data: { name, category: input.category, type: input.type, equipment, loadMode, notes: String(input.notes || '').trim().slice(0, 500) || null, steps: lines(input.steps, 8), tips: lines(input.tips, 8), primary: lines(input.primary, 4) } }
}

export async function createCustomExercise(input = {}) {
  const { fail, session, memberId, gymId } = await memberContext()
  if (fail) return fail
  if (!(await hit('progress_exercise', session.uid, { limit: 20, windowSeconds: 3600 })).ok) return { error: 'Too many new exercises in a short time.' }
  const { data, error } = cleanExercise(input)
  if (error) return { error }
  const mine = (await store.listExercises(memberId, gymId)).filter(e => e.scope === 'member')
  if (mine.length >= 100) return { error: 'You can have up to 100 custom exercises.' }
  if (mine.some(e => e.name.toLowerCase() === data.name.toLowerCase())) return { error: 'You already have an exercise with that name.' }
  const id = await store.createExercise({ ...data, scope: 'member', memberId, gymId })
  revalidate()
  return { success: true, id }
}

export async function archiveCustomExercise(id) {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const ex = await store.getExercise(String(id || ''), memberId, gymId)
  if (!ex || ex.scope !== 'member') return { error: 'Exercise not found.' }
  await store.updateExerciseDoc(ex.id.slice('custom.'.length), { archived: true })
  revalidate()
  return { success: true }
}

export async function updateProgressPrefs(input = {}) {
  const { fail, memberId, gymId } = await memberContext()
  if (fail) return fail
  const patch = {}
  if (input.weight !== undefined) { if (!['kg', 'lb'].includes(input.weight)) return { error: 'Unknown unit.' }; patch['units.weight'] = input.weight }
  if (input.distance !== undefined) { if (!['km', 'mi'].includes(input.distance)) return { error: 'Unknown unit.' }; patch['units.distance'] = input.distance }
  if (input.shareWithTrainer !== undefined) patch.shareWithTrainer = input.shareWithTrainer === true
  const prefs = await store.getPrefs(memberId)
  const next = { units: { ...prefs.units }, shareWithTrainer: prefs.shareWithTrainer }
  if (patch['units.weight']) next.units.weight = patch['units.weight']
  if (patch['units.distance']) next.units.distance = patch['units.distance']
  if ('shareWithTrainer' in patch) next.shareWithTrainer = patch.shareWithTrainer
  const saved = await store.setPrefs(memberId, gymId, next)
  revalidate(); revalidatePath('/trainer/progress')
  return plain({ success: true, prefs: saved })
}

// ------------------------------------------------------------------ trainer (read-only, with consent)

export async function getSharedMemberProgress(memberId) {
  const session = await authorize('trainer')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  if (!(await isEnabled('bgm_progress', session.gymId))) return OFF
  const trainer = await getTrainerForSession()
  const member = await getGymScopedDoc('members', String(memberId || ''), session.gymId)
  if (!trainer || !member || !isMemberAssignedToTrainer(member.data(), trainer.id, session.uid)) return { error: 'This member is not assigned to you.' }
  const prefs = await store.getPrefs(member.id)
  if (!prefs.shareWithTrainer) return { shared: false }
  const { tz } = await getGymContext(session.gymId)
  const todayKey = dateKey(new Date(), tz)
  const [sessions, records, achievements] = await Promise.all([store.listSessions(member.id, session.gymId), store.listRecords(member.id, session.gymId), store.listAchievements(member.id, session.gymId)])
  return plain({ shared: true, prefs, stats: overviewStats(sessions, achievements, { todayKey }), records, recentWorkouts: sessions.slice(0, 10), recentBests: achievements.filter(a => !a.voided).slice(0, 10) })
}

// ------------------------------------------------------------------ super admin: exercise library

export async function getAdminExerciseLibrary() {
  const session = await authorize('super_admin')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  const all = await store.listExercises(null, null, { includeArchived: true })
  return plain({ exercises: all.filter(e => e.builtin || e.scope === 'global').map(e => ({ ...summary(e), hidden: !!e.hidden, archived: !!e.archived, builtin: !!e.builtin, steps: e.builtin ? undefined : e.steps || [], tips: e.builtin ? undefined : e.tips || [] })), categories: CATEGORIES, equipment: EQUIPMENT })
}

export async function saveGlobalExercise(input = {}) {
  const session = await authorize('super_admin')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  const { data, error } = cleanExercise(input)
  if (error) return { error }
  if (input.id) {
    const m = /^global\.([A-Za-z0-9_-]{1,60})$/.exec(String(input.id))
    const doc = m && await store.getExerciseDoc(m[1])
    if (!doc || doc.scope !== 'global') return { error: 'Exercise not found.' }
    await store.updateExerciseDoc(m[1], data)
    await audit(session, 'EXERCISE_UPDATED', { exerciseId: input.id, name: data.name })
    revalidatePath('/super-admin/exercises')
    return { success: true, id: input.id }
  }
  const id = await store.createExercise({ ...data, scope: 'global', createdBy: session.uid })
  await audit(session, 'EXERCISE_CREATED', { exerciseId: id, name: data.name })
  revalidatePath('/super-admin/exercises')
  return { success: true, id }
}

/** Hide/show a built-in exercise, or archive/restore a global one. Saved workouts are never touched. */
export async function setExerciseVisibility(id, visible) {
  const session = await authorize('super_admin')
  if (!session) return UNAUTHORIZED
  if (!adminDb) return NO_DB
  id = String(id || '')
  if (BUILTIN_BY_ID.has(id)) await store.setBuiltinHidden(id, !visible, session.uid)
  else {
    const m = /^global\.([A-Za-z0-9_-]{1,60})$/.exec(id)
    const doc = m && await store.getExerciseDoc(m[1])
    if (!doc || doc.scope !== 'global') return { error: 'Exercise not found.' }
    await store.updateExerciseDoc(m[1], { archived: !visible })
  }
  await audit(session, visible ? 'EXERCISE_SHOWN' : 'EXERCISE_HIDDEN', { exerciseId: id })
  revalidatePath('/super-admin/exercises')
  return { success: true }
}
