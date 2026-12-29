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

export function ZoneDemandGrid({ zones = [], compact = false, emptyHint = 'No facilities are configured yet.' }) {
  if (!zones || zones.length === 0) {
    return <div className="rounded-xl border border-dashed border-border bg-card/50 p-6 text-center text-sm text-muted-foreground">{emptyHint}</div>
  }
  return (
    <div className={`grid gap-3 grid-cols-2 ${compact ? 'md:grid-cols-3' : 'md:grid-cols-3 xl:grid-cols-6'}`} data-testid="zone-grid">
      {zones.map((z) => {
        const pct = typeof z.demand === 'number' ? Math.min(100, z.demand) : null
        const busy = z.members > 0
        return (
          <div key={z.id} className="rounded-xl border border-border bg-card p-4 min-w-0 transition-colors duration-200" data-zone={z.muscleGroup}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {BUILT_IN.has(z.muscleGroup) || !z.emoji
                  ? <span className="h-2 w-2 rounded-full shrink-0" style={{ background: z.color }} aria-hidden="true" />
                  : <span className="text-base leading-none" aria-hidden="true">{z.emoji}</span>}
                <span className="text-[13.5px] font-medium truncate">{z.name}</span>
              </div>
              <span className={`text-[11px] font-medium truncate ${busy ? 'text-foreground/80' : 'text-muted-foreground'}`}>{z.status}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-semibold tabular-nums" data-testid="zone-count">{z.members}</span>
              <span className="text-xs text-muted-foreground">{z.capacity ? `of ${z.capacity}` : (z.members === 1 ? 'member' : 'members')}</span>
            </div>
            {pct !== null && (
              <div className="mt-2.5 h-1.5 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: z.color }} />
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
    <div className="rounded-xl border border-border bg-card p-5">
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
          <div className={`h-full rounded-full transition-[width] duration-500 ease-out ${tone}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="mt-2 text-xs text-muted-foreground">
        Unique members checked in{asOf ? ` · updated ${formatTime(asOf)}` : ''}
      </div>
    </div>
  )
}
