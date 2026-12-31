// Units for BGM Progress. Everything is stored in kg, metres and seconds;
// what the member typed is kept alongside for exact display.
export const KG_PER_LB = 0.45359237
export const M_PER_MI = 1609.344

export const WEIGHT_UNITS = ['kg', 'lb']
export const DISTANCE_UNITS = ['km', 'mi']

const r = (n, step) => Math.round(n / step) * step

export function toKg(value, unit = 'kg') {
  const n = Number(value)
  if (!Number.isFinite(n)) return NaN
  return unit === 'lb' ? n * KG_PER_LB : n
}

/** kg → display unit, rounded sensibly (0.25 kg / 0.5 lb). */
export function fromKg(kg, unit = 'kg') {
  if (kg === null || kg === undefined || !Number.isFinite(Number(kg))) return null
  return unit === 'lb' ? r(Number(kg) / KG_PER_LB, 0.5) : r(Number(kg), 0.25)
}

export function toMeters(value, unit = 'km') {
  const n = Number(value)
  if (!Number.isFinite(n)) return NaN
  return unit === 'mi' ? n * M_PER_MI : n * 1000
}

export function fromMeters(m, unit = 'km') {
  if (m === null || m === undefined || !Number.isFinite(Number(m))) return null
  return Math.round((Number(m) / (unit === 'mi' ? M_PER_MI : 1000)) * 100) / 100
}

/** Accepts "90", "1:30", "1:02:03" (h:m:s) or a number of seconds. */
export function parseDuration(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : NaN
  const s = String(input || '').trim()
  if (!s) return NaN
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s))
  const parts = s.split(':')
  if (parts.length > 3 || parts.some(p => !/^\d{1,3}$/.test(p))) return NaN
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0)
}

export function formatDuration(sec) {
  if (!Number.isFinite(Number(sec))) return '—'
  const t = Math.round(Number(sec)); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export function formatWeight(kg, unit = 'kg') {
  const v = fromKg(kg, unit)
  return v === null ? '—' : `${Number(v.toFixed(2))} ${unit}`
}

export function formatDistance(m, unit = 'km') {
  const v = fromMeters(m, unit)
  return v === null ? '—' : `${v} ${unit}`
}
