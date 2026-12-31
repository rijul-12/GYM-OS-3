// BGM Progress domain logic (pure; no database). Validation, personal bests,
// estimated 1RM, charts and record-based insights. Personal bests are always
// derived from saved sets, never typed in.
import { toKg, toMeters, parseDuration, fromKg, formatWeight, formatDuration, formatDistance } from './units.js'
import { addDaysToKey } from '../dates.js'

export const EXERCISE_TYPES = {
  weight: { label: 'Weight × reps', records: ['max_weight', 'e1rm', 'reps_at_weight'] },
  bodyweight: { label: 'Bodyweight reps', records: ['max_reps', 'max_added'] },
  assisted: { label: 'Assisted reps', records: ['least_assist'] },
  time: { label: 'Time', records: ['max_duration'] },
  distance: { label: 'Distance', records: ['max_distance'] },
  cardio: { label: 'Cardio (time and distance)', records: ['max_duration', 'max_distance'] },
}
export const LOAD_MODES = ['barbell', 'dumbbell', 'machine', 'cable', 'other']

export const RECORD_LABEL = {
  max_weight: 'Heaviest weight', e1rm: 'Estimated 1RM', reps_at_weight: 'Most reps at a weight',
  max_reps: 'Most reps', max_added: 'Heaviest added load', least_assist: 'Least assistance (5+ reps)',
  max_duration: 'Longest time', max_distance: 'Longest distance',
}
const LOWER_IS_BETTER = new Set(['least_assist'])

export const LIMITS = { weightKg: 1000, reps: 200, addedKg: 500, assistKg: 300, durationSec: 24 * 3600, distanceM: 200000, sets: 30, entries: 30, note: 500 }

/** Epley estimate from a set of 1–12 reps; null otherwise. Always an estimate. */
export function estimate1RM(weightKg, reps) {
  if (!(weightKg > 0) || !(reps >= 1) || reps > 12) return null
  return Math.round((reps === 1 ? weightKg : weightKg * (1 + reps / 30)) * 10) / 10
}

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v))
const isInt = (n) => Number.isInteger(n)

/**
 * Validates one set typed by the member (in their units) and returns it in
 * canonical units, or { error }. `n` is the set number for messages.
 */
export function normalizeSet(type, raw = {}, units = {}, n = 1) {
  const wu = units.weight === 'lb' ? 'lb' : 'kg'
  const du = units.distance === 'mi' ? 'mi' : 'km'
  const out = { id: String(raw.id || '').slice(0, 40) || null, warmup: !!raw.warmup, unit: wu }
  const fail = (msg) => ({ error: `Set ${n}: ${msg}` })
  const reps = num(raw.reps)
  const needReps = () => {
    if (reps === null) return 'enter the reps.'
    if (!isInt(reps) || reps < 1 || reps > LIMITS.reps) return `reps must be a whole number from 1 to ${LIMITS.reps}.`
    return null
  }
  const weightField = (key, max, label, required) => {
    const v = num(raw[key])
    if (v === null) return required ? { err: `enter the ${label}.` } : { kg: null }
    if (!Number.isFinite(v) || v < 0) return { err: `${label} can't be negative.` }
    const kg = Math.round(toKg(v, wu) * 1000) / 1000
    if (kg > max) return { err: `${label} looks too high.` }
    return { kg }
  }
  if (type === 'weight') {
    const w = weightField('weight', LIMITS.weightKg, 'weight', true); if (w.err) return fail(w.err)
    const e = needReps(); if (e) return fail(e)
    Object.assign(out, { weightKg: w.kg, reps })
  } else if (type === 'bodyweight') {
    const e = needReps(); if (e) return fail(e)
    const a = weightField('added', LIMITS.addedKg, 'added weight', false); if (a.err) return fail(a.err)
    Object.assign(out, { reps, addedKg: a.kg || null })
  } else if (type === 'assisted') {
    const a = weightField('assist', LIMITS.assistKg, 'assistance', true); if (a.err) return fail(a.err)
    const e = needReps(); if (e) return fail(e)
    Object.assign(out, { reps, assistKg: a.kg })
  } else if (type === 'time' || type === 'cardio' || type === 'distance') {
    const hasDur = !(raw.duration === '' || raw.duration === null || raw.duration === undefined)
    const hasDist = num(raw.distance) !== null
    if (type === 'time' && !hasDur) return fail('enter the time.')
    if (type === 'distance' && !hasDist) return fail('enter the distance.')
    if (type === 'cardio' && !hasDur) return fail('enter the time.')
    if (hasDur) {
      const s = parseDuration(raw.duration)
      if (!Number.isFinite(s) || s < 1 || s > LIMITS.durationSec) return fail('time must be like 1:30 (minutes:seconds), up to 24 hours.')
      out.durationSec = s
    }
    if (hasDist) {
      const d = num(raw.distance)
      if (!Number.isFinite(d) || d <= 0) return fail('distance must be more than 0.')
      const m = Math.round(toMeters(d, du))
      if (m > LIMITS.distanceM) return fail('distance looks too high.')
      out.distanceM = m; out.dunit = du
    }
    if (type === 'distance') { const w = weightField('weight', LIMITS.weightKg, 'weight', false); if (w.err) return fail(w.err); if (w.kg) out.weightKg = w.kg }
  } else return { error: 'Unknown exercise type.' }
  const rpe = num(raw.rpe)
  if (rpe !== null) {
    if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10 || Math.round(rpe * 2) !== rpe * 2) return fail('effort (RPE) must be 1–10 in half steps.')
    out.rpe = rpe
  }
  return { set: out }
}

/** Validates a whole workout. `resolve(exerciseId)` returns the exercise or null. */
export function normalizeWorkout(input = {}, { resolve, units = {}, todayKey }) {
  const date = String(input.date || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Choose the workout date.' }
  if (todayKey && date > todayKey) return { error: "The workout date can't be in the future." }
  if (todayKey && date < addDaysToKey(todayKey, -730)) return { error: 'The workout date is more than two years ago.' }
  const rawEntries = Array.isArray(input.entries) ? input.entries : []
  if (rawEntries.length === 0) return { error: 'Add at least one exercise.' }
  if (rawEntries.length > LIMITS.entries) return { error: `A workout can have up to ${LIMITS.entries} exercises.` }
  const entries = []
  for (const [i, e] of rawEntries.entries()) {
    const ex = resolve(String(e?.exerciseId || ''))
    if (!ex) return { error: `Exercise ${i + 1} wasn't found. It may have been removed.` }
    const rawSets = Array.isArray(e.sets) ? e.sets : []
    if (rawSets.length === 0) return { error: `${ex.name}: add at least one set.` }
    if (rawSets.length > LIMITS.sets) return { error: `${ex.name}: up to ${LIMITS.sets} sets.` }
    const sets = []
    for (const [j, s] of rawSets.entries()) {
      const res = normalizeSet(ex.type, s, units, j + 1)
      if (res.error) return { error: `${ex.name} — ${res.error}` }
      res.set.id = res.set.id && /^[A-Za-z0-9_-]{1,40}$/.test(res.set.id) ? res.set.id : `s${i}_${j}_${Math.random().toString(36).slice(2, 8)}`
      sets.push(res.set)
    }
    entries.push({
      entryId: `e${i}`, exerciseId: ex.id,
      exercise: { name: ex.name, category: ex.category, type: ex.type, loadMode: ex.loadMode || null },
      sets, note: String(e.note || '').trim().slice(0, LIMITS.note) || null,
    })
  }
  const quick = input.quick === true && entries.length === 1 && entries[0].sets.length === 1
  return { workout: { date, entries, note: String(input.note || '').trim().slice(0, LIMITS.note) || null, ...(quick ? { quick: true } : {}) } }
}

// ---------------------------------------------------------------- personal bests

const better = (kind, a, b) => (b === undefined || b === null ? true : LOWER_IS_BETTER.has(kind) ? a < b : a > b)

/** Value of one set for one record kind, or null if the set doesn't count. */
export function setValue(kind, set) {
  if (!set || set.warmup) return null
  switch (kind) {
    case 'max_weight': return set.weightKg > 0 && set.reps >= 1 ? set.weightKg : null
    case 'e1rm': return estimate1RM(set.weightKg, set.reps)
    case 'max_reps': return set.reps >= 1 ? set.reps : null
    case 'max_added': return set.addedKg > 0 && set.reps >= 1 ? set.addedKg : null
    case 'least_assist': return set.assistKg >= 0 && set.reps >= 5 ? set.assistKg : null
    case 'max_duration': return set.durationSec > 0 ? set.durationSec : null
    case 'max_distance': return set.distanceM > 0 ? set.distanceM : null
    default: return null
  }
}

const weightKey = (kg) => String(Math.round(kg * 4) / 4)

/**
 * All personal records for one exercise, from that member's saved workouts.
 * The earliest set that reached a value keeps the record (ties don't move it).
 */
export function computeRecords(type, exerciseId, sessions) {
  const kinds = EXERCISE_TYPES[type]?.records || []
  const recs = {}
  const ordered = [...sessions].sort((a, b) => (a.date === b.date ? String(a.createdAt || '').localeCompare(String(b.createdAt || '')) : a.date.localeCompare(b.date)))
  for (const s of ordered) {
    for (const e of s.entries || []) {
      if (e.exerciseId !== exerciseId) continue
      for (const set of e.sets || []) {
        for (const kind of kinds) {
          if (kind === 'reps_at_weight') {
            if (set.warmup || !(set.weightKg > 0) || !(set.reps >= 1)) continue
            const k = weightKey(set.weightKg)
            recs.reps_at_weight = recs.reps_at_weight || {}
            if (better('reps', set.reps, recs.reps_at_weight[k]?.value)) recs.reps_at_weight[k] = { value: set.reps, weightKg: set.weightKg, sessionId: s.id, setId: set.id, date: s.date }
            continue
          }
          const v = setValue(kind, set)
          if (v === null) continue
          if (better(kind, v, recs[kind]?.value)) recs[kind] = { value: v, reps: set.reps ?? null, weightKg: set.weightKg ?? null, sessionId: s.id, setId: set.id, date: s.date }
        }
      }
    }
  }
  return recs
}

/**
 * New personal bests set by `sessionId`, compared with the records before the
 * save. Only improvements on an earlier record count; a first-ever log is not
 * celebrated (there is nothing to beat yet).
 */
export function newAchievements(before = {}, after = {}, sessionId) {
  const out = []
  for (const [kind, rec] of Object.entries(after)) {
    if (kind === 'reps_at_weight') {
      for (const [w, r] of Object.entries(rec || {})) {
        const prev = before.reps_at_weight?.[w]
        if (r.sessionId === sessionId && prev && r.value > prev.value) out.push({ kind, value: r.value, previous: prev.value, weightKg: r.weightKg, setId: r.setId, date: r.date })
      }
      continue
    }
    const prev = before[kind]
    if (rec.sessionId === sessionId && prev && better(kind, rec.value, prev.value)) out.push({ kind, value: rec.value, previous: prev.value, reps: rec.reps, weightKg: rec.weightKg, setId: rec.setId, date: rec.date })
  }
  return out
}

/** Whether a saved achievement is still backed by its source set (after edits or deletes). */
export function achievementStillValid(a, sessions) {
  const s = sessions.find(x => x.id === a.sessionId)
  const set = s?.entries?.flatMap(e => e.exerciseId === a.exerciseId ? e.sets : []).find(x => x.id === a.setId)
  if (!set) return false
  if (a.kind === 'reps_at_weight') return !set.warmup && set.reps >= a.value && weightKey(set.weightKg) === weightKey(a.weightKg)
  const v = setValue(a.kind, set)
  return v !== null && (LOWER_IS_BETTER.has(a.kind) ? v <= a.value : v >= a.value)
}

export function describeRecord(kind, rec, units = {}, loadMode) {
  const wu = units.weight === 'lb' ? 'lb' : 'kg', du = units.distance === 'mi' ? 'mi' : 'km'
  const each = loadMode === 'dumbbell' ? ' each' : ''
  switch (kind) {
    case 'max_weight': return `${formatWeight(rec.value, wu)}${each} × ${rec.reps}`
    case 'e1rm': return `≈ ${formatWeight(rec.value, wu)}${each} (estimate)`
    case 'reps_at_weight': return `${rec.value} reps at ${formatWeight(rec.weightKg, wu)}${each}`
    case 'max_reps': return `${rec.value} reps`
    case 'max_added': return `+${formatWeight(rec.value, wu)} × ${rec.reps}`
    case 'least_assist': return `${formatWeight(rec.value, wu)} assistance × ${rec.reps}`
    case 'max_duration': return formatDuration(rec.value)
    case 'max_distance': return formatDistance(rec.value, du)
    default: return String(rec.value)
  }
}

export function describeImprovement(kind, a, units = {}) {
  const wu = units.weight === 'lb' ? 'lb' : 'kg', du = units.distance === 'mi' ? 'mi' : 'km'
  const d = Math.abs(a.value - a.previous)
  if (['max_weight', 'e1rm', 'max_added', 'least_assist'].includes(kind)) return `${kind === 'least_assist' ? '−' : '+'}${formatWeight(d, wu)}`
  if (kind === 'max_duration') return `+${formatDuration(d)}`
  if (kind === 'max_distance') return `+${formatDistance(d, du)}`
  return `+${d} rep${d === 1 ? '' : 's'}`
}

// ---------------------------------------------------------------- charts and insights

/** One point per workout for one exercise: the best of each measure that day. */
export function exerciseSeries(exerciseId, sessions) {
  const pts = []
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const sets = (s.entries || []).filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets).filter(x => !x.warmup)
    if (!sets.length) continue
    const p = { date: s.date, sessionId: s.id, sets: sets.length }
    const w = sets.filter(x => x.weightKg > 0 && x.reps >= 1)
    if (w.length) {
      const top = Math.max(...w.map(x => x.weightKg))
      p.topWeight = top
      p.topReps = Math.max(...w.filter(x => x.weightKg === top).map(x => x.reps))
      const e = w.map(x => estimate1RM(x.weightKg, x.reps)).filter(Boolean)
      if (e.length) p.e1rm = Math.max(...e)
    }
    const reps = sets.filter(x => x.reps >= 1).map(x => x.reps); if (reps.length) p.maxReps = Math.max(...reps)
    const assist = sets.filter(x => x.assistKg >= 0 && x.reps >= 1).map(x => x.assistKg); if (assist.length) p.minAssist = Math.min(...assist)
    const dur = sets.filter(x => x.durationSec > 0).map(x => x.durationSec); if (dur.length) p.maxDuration = Math.max(...dur)
    const dist = sets.filter(x => x.distanceM > 0).map(x => x.distanceM); if (dist.length) p.maxDistance = Math.max(...dist)
    const prev = pts[pts.length - 1]
    if (prev && prev.date === p.date) { // two workouts on one day: keep the better of each
      for (const k of ['topWeight', 'e1rm', 'maxReps', 'maxDuration', 'maxDistance']) if (p[k] !== undefined && !(prev[k] >= p[k])) prev[k] = p[k]
      if (p.minAssist !== undefined && !(prev.minAssist <= p.minAssist)) prev.minAssist = p.minAssist
      prev.sets += p.sets
    } else pts.push(p)
  }
  return pts
}

const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)

/**
 * Plain-language observations backed only by the member's own records.
 * Nothing here prescribes maximal attempts; suggestions stay conservative.
 */
export function exerciseInsights(type, series, { todayKey, units = {}, achievements = [], loadMode } = {}) {
  const out = []
  if (!series.length) return out
  const wu = units.weight === 'lb' ? 'lb' : 'kg'
  const each = loadMode === 'dumbbell' ? ' each' : ''
  const last = series[series.length - 1]
  const gap = todayKey ? daysBetween(last.date, todayKey) : 0
  if (gap >= 21) out.push({ tone: 'info', text: `You last recorded this exercise ${gap} days ago. Coming back a little lighter than before is normal.` })
  const recentPB = achievements.filter(a => !a.voided && todayKey && daysBetween(a.date, todayKey) <= 14)
  if (recentPB.length) out.push({ tone: 'good', text: `You set ${recentPB.length === 1 ? 'a personal best' : `${recentPB.length} personal bests`} on this exercise in the last two weeks.` })

  if (type === 'weight' && series.length >= 2) {
    const prev = series[series.length - 2]
    const last3 = series.slice(-3)
    if (last.topWeight > prev.topWeight) {
      out.push({ tone: 'good', text: `Your top working weight went up from ${formatWeight(prev.topWeight, wu)}${each} to ${formatWeight(last.topWeight, wu)}${each} since your previous session.` })
    } else if (last3.length === 3 && last3.every(p => p.topWeight === last.topWeight)) {
      const repsUp = last3[0].topReps < last3[1].topReps && last3[1].topReps <= last3[2].topReps && last3[0].topReps < last3[2].topReps
      if (repsUp) out.push({ tone: 'good', text: `At ${formatWeight(last.topWeight, wu)}${each}, your reps rose from ${last3[0].topReps} to ${last3[2].topReps} over your last 3 sessions. Once those reps feel steady and controlled, a small weight step is a common next move.` })
      else out.push({ tone: 'info', text: `Your top working weight has stayed at ${formatWeight(last.topWeight, wu)}${each} for your last 3 sessions. Aiming for one more clean rep before adding weight is a common way to keep progressing. Your gym's trainer can help you plan the next step.` })
    }
    const window = series.filter(p => todayKey && daysBetween(p.date, todayKey) <= 30 && p.e1rm)
    if (window.length >= 2) {
      const first = window[0].e1rm, end = window[window.length - 1].e1rm
      const pct = Math.round(((end - first) / first) * 100)
      if (pct >= 2) out.push({ tone: 'good', text: `Your estimated 1RM is up about ${pct}% over the last 30 days. This is an estimate from your working sets, not a tested maximum.` })
    }
  } else if ((type === 'bodyweight' || type === 'assisted') && series.length >= 2) {
    const prev = series[series.length - 2]
    if (last.maxReps > prev.maxReps) out.push({ tone: 'good', text: `Your best set went from ${prev.maxReps} to ${last.maxReps} reps since your previous session.` })
    if (type === 'assisted' && last.minAssist < prev.minAssist) out.push({ tone: 'good', text: `You used less assistance than last time (${formatWeight(last.minAssist, wu)}, down from ${formatWeight(prev.minAssist, wu)}).` })
  } else if ((type === 'time' || type === 'cardio') && series.length >= 2) {
    const prev = series[series.length - 2]
    if (last.maxDuration > prev.maxDuration) out.push({ tone: 'good', text: `Your longest effort went from ${formatDuration(prev.maxDuration)} to ${formatDuration(last.maxDuration)}.` })
  }
  if (series.length < 3 && !out.some(o => o.tone === 'good')) out.push({ tone: 'info', text: `Log this exercise a few more times and trends will show up here.` })
  return out
}

/** Monday-based week key (YYYY-MM-DD of that Monday). */
export function weekKey(dateKey) {
  const d = new Date(dateKey + 'T00:00:00Z'); const dow = (d.getUTCDay() + 6) % 7
  return addDaysToKey(dateKey, -dow)
}

/** Overview figures from the member's workouts and achievements. */
export function overviewStats(sessions, achievements, { todayKey, weeks = 12 } = {}) {
  const thisWeek = weekKey(todayKey)
  const weekly = Array.from({ length: weeks }, (_, i) => ({ week: addDaysToKey(thisWeek, -7 * (weeks - 1 - i)), workouts: 0 }))
  const byWeek = new Map(weekly.map(w => [w.week, w]))
  const exercises = new Set(); const activeWeeks = new Set()
  for (const s of sessions) {
    const wk = weekKey(s.date); activeWeeks.add(wk)
    if (byWeek.has(wk)) byWeek.get(wk).workouts++
    for (const e of s.entries || []) exercises.add(e.exerciseId)
  }
  let streak = 0
  for (let wk = activeWeeks.has(thisWeek) ? thisWeek : addDaysToKey(thisWeek, -7); activeWeeks.has(wk); wk = addDaysToKey(wk, -7)) streak++
  const valid = achievements.filter(a => !a.voided)
  const recent = valid.filter(a => daysBetween(a.date, todayKey) <= 30)
  const improved = [...new Map(recent.sort((a, b) => b.date.localeCompare(a.date)).map(a => [a.exerciseId, a])).values()].slice(0, 6)
  const last8 = weekly.slice(-8)
  return {
    workouts: sessions.length, exercisesTracked: exercises.size, personalBests: valid.length,
    thisWeek: byWeek.get(thisWeek)?.workouts || 0, streakWeeks: streak,
    avgPerWeek: Math.round((last8.reduce((n, w) => n + w.workouts, 0) / last8.length) * 10) / 10,
    weekly, recentlyImproved: improved,
  }
}

export { fromKg }

/** Stable key for one achievement, used as its document id. */
export function achievementKey(exerciseId, a) {
  const w = a.kind === 'reps_at_weight' ? weightKey(a.weightKg).replace('.', '_') : ''
  return `${a.sessionId}__${exerciseId}__${a.kind}__${w}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300)
}

/**
 * The full personal-best history for one exercise, replayed from saved
 * workouts in date order. Every entry is a moment a saved set beat an earlier
 * saved record. Because it is rebuilt from scratch, edits and deletions of any
 * workout always leave a consistent history.
 */
export function achievementHistory(type, exerciseId, sessions) {
  const ordered = [...sessions].filter(s => (s.entries || []).some(e => e.exerciseId === exerciseId))
    .sort((a, b) => (a.date === b.date ? String(a.createdAt || '').localeCompare(String(b.createdAt || '')) : a.date.localeCompare(b.date)))
  const out = []
  let prev = {}
  for (let i = 0; i < ordered.length; i++) {
    const next = computeRecords(type, exerciseId, ordered.slice(0, i + 1))
    for (const a of newAchievements(prev, next, ordered[i].id)) out.push({ ...a, sessionId: ordered[i].id, key: achievementKey(exerciseId, { ...a, sessionId: ordered[i].id }) })
    prev = next
  }
  return out
}

// ---------------------------------------------------------------- quick PBs

/** The one number a "Quick PB" tracks for each exercise type, and whether lower is better. */
export function quickMetric(type, series = []) {
  if (type === 'weight') return { key: 'topWeight', lowerIsBetter: false, kind: 'weight' }
  if (type === 'bodyweight') return { key: 'maxReps', lowerIsBetter: false, kind: 'reps' }
  if (type === 'assisted') return { key: 'minAssist', lowerIsBetter: true, kind: 'weight' }
  if (type === 'time') return { key: 'maxDuration', lowerIsBetter: false, kind: 'duration' }
  if (type === 'distance') return { key: 'maxDistance', lowerIsBetter: false, kind: 'distance' }
  // cardio: distance if they've ever logged one, else time
  return series.some(p => p.maxDistance > 0) ? { key: 'maxDistance', lowerIsBetter: false, kind: 'distance' } : { key: 'maxDuration', lowerIsBetter: false, kind: 'duration' }
}

/** One simple line per exercise: every saved day's best, the current best and the change since the first entry. */
export function quickSummary(exercise, sessions) {
  const series = exerciseSeries(exercise.id, sessions)
  const m = quickMetric(exercise.type, series)
  const points = series.filter(p => p[m.key] !== undefined && p[m.key] !== null).map(p => ({ date: p.date, value: p[m.key], reps: m.key === 'topWeight' ? p.topReps : null }))
  if (!points.length) return null
  const pick = (a, b) => (m.lowerIsBetter ? (b.value < a.value ? b : a) : (b.value > a.value ? b : a))
  const best = points.reduce(pick)
  const first = points[0], last = points[points.length - 1]
  return { metric: m, points, best, first, last, change: Math.round((last.value - first.value) * 100) / 100 }
}
