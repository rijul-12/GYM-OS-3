'use client'
import { formatTime } from '@/components/ui-kit'

/**
 * Workout demand per facility: how many of the members currently in the gym
 * chose that muscle group. A percentage is shown only when the owner set a
 * capacity for the zone — otherwise just the head-count.
 */
// The built-in zones carry emoji in their stored settings; the grid shows a
// colour marker for those instead, and keeps an owner's own emoji for custom
// facilities they created.
const BUILT_IN = new Set(['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio', 'Yoga', 'Swimming', 'Multi'])

// Light tile colours (yellow, lime) need dark text to stay readable.
function isLight(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
  if (!m) return false
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170
}

export function ZoneDemandGrid({ zones = [], compact = false, emptyHint = 'No facilities are configured yet.' }) {
  if (!zones || zones.length === 0) {
    return <div className="rounded-xl border border-dashed border-border bg-card/50 p-6 text-center text-sm text-muted-foreground">{emptyHint}</div>
  }
  return (
    <div className={`stagger grid gap-3 grid-cols-2 ${compact ? 'md:grid-cols-3' : 'md:grid-cols-3 xl:grid-cols-6'}`} data-testid="zone-grid">
      {zones.map((z) => {
        const pct = typeof z.demand === 'number' ? Math.min(100, z.demand) : null
        const busy = z.members > 0
        const dark = busy && isLight(z.color)
        return (
          <div
            key={z.id}
            className={`lift relative overflow-hidden rounded-xl p-4 min-w-0 border ${busy ? `border-transparent ${dark ? 'text-zinc-900' : 'text-white'}` : 'border-border bg-card'}`}
            style={busy ? { backgroundImage: `linear-gradient(140deg, ${z.color}, ${z.color}c7)`, boxShadow: `0 10px 24px -14px ${z.color}` } : { backgroundImage: `linear-gradient(140deg, ${z.color}14, transparent 70%)` }}
            data-zone={z.muscleGroup}
          >
            {busy && <div aria-hidden="true" className="pointer-events-none absolute -right-6 -top-8 h-20 w-20 rounded-full bg-white/20 blur-xl" />}
            <div className="relative flex items-center gap-2 min-w-0">
                {BUILT_IN.has(z.muscleGroup) || !z.emoji
                  ? <span className={`h-2 w-2 rounded-full shrink-0 ${busy ? (dark ? 'bg-zinc-900' : 'bg-white') : ''}`} style={busy ? undefined : { background: z.color }} aria-hidden="true" />
                  : <span className="text-base leading-none" aria-hidden="true">{z.emoji}</span>}
              <span className="text-[13.5px] font-medium truncate">{z.name}</span>
            </div>
            <div className="relative mt-3 flex items-baseline gap-1.5">
              <span className="font-display text-3xl font-bold tabular-nums" data-testid="zone-count">{z.members}</span>
              <span className={`text-xs ${busy ? 'opacity-80' : 'text-muted-foreground'}`}>{z.capacity ? `of ${z.capacity}` : (z.members === 1 ? 'member' : 'members')}</span>
            </div>
            <div className={`relative mt-0.5 text-[11px] font-medium truncate ${busy ? 'opacity-80' : 'text-muted-foreground'}`}>{z.status}</div>
            {pct !== null && (
              <div className={`relative mt-2.5 h-1.5 rounded-full overflow-hidden ${busy ? (dark ? 'bg-black/15' : 'bg-white/25') : 'bg-muted'}`}>
                <div className="grow-x h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: busy ? (dark ? '#18181b' : '#fff') : z.color }} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Unique members currently checked in, against capacity when the owner configured one. */
export function OccupancyCard({ insideCount = 0, capacity = null, asOf = null }) {
  const pct = capacity ? Math.min(100, Math.round((insideCount / capacity) * 100)) : null
  const tone = pct === null ? '' : pct >= 90 ? 'bg-destructive' : pct >= 60 ? 'bg-warning' : 'bg-success'
  return (
    <div className="lift rounded-xl border border-border bg-card bg-gradient-to-br from-emerald-500/[0.07] to-transparent p-5">
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 animate-ping [animation-duration:2s]" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
        </span>
        In the gym right now
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-display text-4xl font-semibold tabular-nums" data-testid="inside-count">{insideCount}</span>
        <span className="text-sm text-muted-foreground">{capacity ? `of ${capacity} capacity` : (insideCount === 1 ? 'member' : 'members')}</span>
      </div>
      {pct !== null && (
        <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Capacity used">
          <div className={`grow-x h-full rounded-full transition-[width] duration-500 ease-out ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="mt-2 text-xs text-muted-foreground">
        Unique members checked in{asOf ? ` · updated ${formatTime(asOf)}` : ''}
      </div>
    </div>
  )
}
