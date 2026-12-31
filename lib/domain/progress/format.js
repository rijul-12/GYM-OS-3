// Display helpers for BGM Progress (shared by screens; no database).
import { formatWeight, formatDuration, formatDistance, fromKg, fromMeters } from './units.js'
import { RECORD_LABEL, describeRecord, describeImprovement } from './engine.js'

export { RECORD_LABEL, describeRecord, describeImprovement, formatWeight, formatDuration, formatDistance }

export const TYPE_LABEL = { weight: 'Weight × reps', bodyweight: 'Bodyweight', assisted: 'Assisted', time: 'Timed', distance: 'Distance', cardio: 'Cardio' }

/** What the weight field means for this exercise, shown beside the input. */
export function weightHint(loadMode) {
  if (loadMode === 'barbell') return 'Total weight, including the bar'
  if (loadMode === 'dumbbell') return 'Weight of one dumbbell'
  if (loadMode === 'machine' || loadMode === 'cable') return 'Weight on the stack or plates loaded'
  return null
}

export function describeSet(type, s, units = {}, loadMode) {
  const wu = units.weight === 'lb' ? 'lb' : 'kg', du = units.distance === 'mi' ? 'mi' : 'km'
  const each = loadMode === 'dumbbell' ? ' each' : ''
  switch (type) {
    case 'weight': return `${formatWeight(s.weightKg, wu)}${each} × ${s.reps}`
    case 'bodyweight': return s.addedKg ? `+${formatWeight(s.addedKg, wu)} × ${s.reps}` : `${s.reps} reps`
    case 'assisted': return `${formatWeight(s.assistKg, wu)} assist × ${s.reps}`
    case 'time': return formatDuration(s.durationSec)
    case 'distance': return [formatDistance(s.distanceM, du), s.weightKg ? `${formatWeight(s.weightKg, wu)}${each}` : null].filter(Boolean).join(' · ')
    case 'cardio': return [s.durationSec ? formatDuration(s.durationSec) : null, s.distanceM ? formatDistance(s.distanceM, du) : null].filter(Boolean).join(' · ')
    default: return ''
  }
}

/** Stored (canonical) set → values for the form, in the member's units. */
export function setToForm(type, s, units = {}) {
  const wu = units.weight === 'lb' ? 'lb' : 'kg', du = units.distance === 'mi' ? 'mi' : 'km'
  const w = (kg) => (kg === null || kg === undefined ? '' : String(fromKg(kg, wu)))
  return {
    id: s.id, warmup: !!s.warmup, rpe: s.rpe ?? '',
    weight: w(s.weightKg), reps: s.reps ?? '', added: w(s.addedKg), assist: w(s.assistKg),
    duration: s.durationSec ? formatDuration(s.durationSec) : '', distance: s.distanceM ? String(fromMeters(s.distanceM, du)) : '',
  }
}

/** Headline record kinds per exercise type, best first. */
export const HEADLINE = { weight: ['max_weight', 'e1rm'], bodyweight: ['max_reps', 'max_added'], assisted: ['least_assist'], time: ['max_duration'], distance: ['max_distance'], cardio: ['max_distance', 'max_duration'] }

export function formatDay(key) {
  if (!key) return '—'
  const d = new Date(`${key}T12:00:00Z`)
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
export function formatDayYear(key) {
  if (!key) return '—'
  return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
