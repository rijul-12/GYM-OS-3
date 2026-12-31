'use client'
import { useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Trophy, TrendingUp, TrendingDown, ChevronRight, Search, CalendarDays, Zap } from 'lucide-react'
import { AreaChart, Area, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART_TOOLTIP } from '@/lib/chart-theme'
import { Card, Empty, Field, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { ExercisePicker } from '@/components/progress/exercise-picker'
import { PbCelebration } from '@/components/progress/pb-celebration'
import { catTint } from '@/components/progress/category-tint'
import { weightHint, formatDay, formatDayYear, formatDuration } from '@/lib/domain/progress/format'
import { fromKg, fromMeters } from '@/lib/domain/progress/units'
import { saveWorkout } from '@/actions/db/progress'

// Popular lifts shown as one-tap chips, in this order, when the gym hasn't hidden them.
const POPULAR = ['chest.barbell-bench-press', 'legs.barbell-squat', 'back.deadlift', 'shoulders.overhead-barbell-press', 'back.pull-ups', 'back.lat-pulldown', 'chest.push-ups', 'legs.leg-press', 'biceps.barbell-curl', 'core.plank', 'cardio.treadmill']

const rid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 32)

/** The display value and chart number of one quick-PB point. */
function show(kind, v, units, loadMode) {
  if (kind === 'weight') { const n = fromKg(v, units.weight); return { text: `${Number(n.toFixed(2))} ${units.weight}${loadMode === 'dumbbell' ? ' each' : ''}`, num: n } }
  if (kind === 'reps') return { text: `${v} rep${v === 1 ? '' : 's'}`, num: v }
  if (kind === 'duration') return { text: formatDuration(v), num: Math.round((v / 60) * 100) / 100 }
  const n = fromMeters(v, units.distance); return { text: `${n} ${units.distance}`, num: n }
}

/** Which boxes the quick form shows for an exercise type. */
function fieldsFor(type, units) {
  switch (type) {
    case 'weight': return [{ key: 'weight', label: `Weight (${units.weight})`, mode: 'decimal', big: true }, { key: 'reps', label: 'Reps', mode: 'numeric', hint: 'Leave empty for a single lift' }]
    case 'bodyweight': return [{ key: 'reps', label: 'Reps in one go', mode: 'numeric', big: true }]
    case 'assisted': return [{ key: 'assist', label: `Assistance (${units.weight})`, mode: 'decimal', big: true, hint: 'Less assistance is better' }, { key: 'reps', label: 'Reps', mode: 'numeric' }]
    case 'time': return [{ key: 'duration', label: 'Time (min:sec)', mode: 'text', big: true, placeholder: '1:30' }]
    case 'distance': return [{ key: 'distance', label: `Distance (${units.distance})`, mode: 'decimal', big: true }]
    case 'cardio': return [{ key: 'distance', label: `Distance (${units.distance})`, mode: 'decimal', big: true }, { key: 'duration', label: 'Time (min:sec)', mode: 'text', placeholder: '20:00' }]
    default: return []
  }
}

export default function QuickClient({ data, initialExercise }) {
  const router = useRouter()
  const formRef = useRef(null)
  const [pending, start] = useTransition()
  const ok = data && !data.error
  const units = ok ? data.prefs.units : { weight: 'kg', distance: 'km' }
  const byId = useMemo(() => Object.fromEntries((ok ? data.exercises : []).map(e => [e.id, e])), [ok, data])
  const [exerciseId, setExerciseId] = useState(initialExercise && byId[initialExercise] ? initialExercise : null)
  const [values, setValues] = useState({})
  const [date, setDate] = useState(ok ? data.todayKey : '')
  const [otherDay, setOtherDay] = useState(false)
  const [picker, setPicker] = useState(false)
  const [pbs, setPbs] = useState(null)
  const [requestId, setRequestId] = useState(rid)
  const [error, setError] = useState(null)

  if (!ok) return <ProgressFrame title="Quick PB" error={data?.error} />

  const ex = exerciseId ? byId[exerciseId] : null
  const tracked = data.items.map(i => i.exercise.id)
  const chips = [...new Set([...tracked, ...POPULAR])].filter(id => byId[id]).slice(0, 10)
  const fields = ex ? fieldsFor(ex.type, units) : []

  const choose = (id) => {
    setExerciseId(id); setValues({}); setError(null)
    requestAnimationFrame(() => formRef.current?.querySelector('input[inputmode]')?.focus())
  }
  const update = (id) => { choose(id); formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  const save = () => start(async () => {
    setError(null)
    const set = { ...values }
    if (ex.type === 'weight' && !String(set.reps || '').trim()) set.reps = '1'
    try {
      const res = await saveWorkout({ date, units, requestId, quick: true, entries: [{ exerciseId: ex.id, sets: [set] }] })
      if (res?.error) { setError(res.error.replace(/^.* — Set 1: /, '')); return }
      setRequestId(rid()); setValues({}); setDate(data.todayKey); setOtherDay(false)
      const item = data.items.find(i => i.exercise.id === ex.id)
      const simple = { weight: ['max_weight'], bodyweight: ['max_reps'], assisted: ['least_assist'], time: ['max_duration'], distance: ['max_distance'], cardio: ['max_distance', 'max_duration'] }[ex.type] || []
      const shown = (res.achievements || []).filter(a => simple.includes(a.kind))
      if (shown.length) setPbs(shown)
      else if (!item) toast.success('Saved as your starting point', { description: 'Beat it next time and BGM will celebrate.' })
      else toast.success('Saved', { description: `Your best is still ${show(item.metric.kind, item.best.value, units, ex.loadMode).text}. Keep going!` })
      router.refresh()
    } catch {
      toast.error('Not saved: no connection.', { description: 'Please try again.' })
    }
  })

  const canSave = ex && fields.filter(f => f.big).every(f => String(values[f.key] || '').trim()) && !pending

  return (
    <ProgressFrame title="Quick PB">
      <div className="max-w-3xl mx-auto space-y-4">
        <section ref={formRef} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="quick-title" data-testid="quick-form">
          <div className="flex items-start gap-3 mb-4">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0"><Zap className="h-5 w-5" aria-hidden="true" /></div>
            <div>
              <h2 id="quick-title" className="font-display text-lg font-semibold tracking-tight">Add your best</h2>
              <p className="text-sm text-muted-foreground">No sets, no fuss. Pick an exercise, type your best and save. Update it whenever you beat it.</p>
            </div>
          </div>

          <div className="text-[13px] font-medium mb-2">1. Exercise</div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Choose an exercise">
            {chips.map(id => (
              <button key={id} type="button" onClick={() => choose(id)} aria-pressed={exerciseId === id} data-testid="quick-chip"
                className={`h-10 px-3.5 rounded-full text-sm border transition-colors ${exerciseId === id ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:border-ring/60'}`}>
                {byId[id].name}
              </button>
            ))}
            <button type="button" onClick={() => setPicker(true)} className="h-10 px-3.5 rounded-full text-sm border border-dashed border-border text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5" data-testid="quick-other">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />Other exercise
            </button>
          </div>

          {ex && (
            <div className="mt-5 space-y-4">
              <div className="text-[13px] font-medium">2. Your best for <span className="text-primary">{ex.name}</span>
                {weightHint(ex.loadMode) && ex.type === 'weight' && <span className="block text-xs font-normal text-muted-foreground mt-0.5">{weightHint(ex.loadMode)}</span>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {fields.map(f => (
                  <Field key={f.key} label={f.label} hint={f.hint}>
                    <input inputMode={f.mode} autoComplete="off" placeholder={f.placeholder || '0'} value={values[f.key] || ''}
                      onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} data-testid={`quick-${f.key}`}
                      className={`${inputClass} ${f.big ? 'h-14 text-2xl font-semibold' : 'h-14 text-lg'} text-center tabular-nums`} />
                  </Field>
                ))}
              </div>
              <div className="text-sm">
                {otherDay ? (
                  <Field label="Date">
                    <div className="relative"><CalendarDays className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" aria-hidden="true" />
                      <input type="date" className={`${inputClass} pl-9 w-auto`} value={date} max={data.todayKey} onChange={e => setDate(e.target.value)} data-testid="quick-date" /></div>
                  </Field>
                ) : (
                  <span className="text-muted-foreground">Date: <span className="text-foreground font-medium">Today</span> · <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setOtherDay(true)}>different day?</button></span>
                )}
              </div>
              {error && <p className="text-sm text-destructive" role="alert" data-testid="quick-error">{error}</p>}
              <Button className="w-full h-12 text-base" disabled={!canSave} onClick={save} data-testid="quick-save">
                <Trophy className="h-4 w-4 mr-2" aria-hidden="true" />{pending ? 'Saving…' : 'Save my best'}
              </Button>
            </div>
          )}
        </section>

        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight mb-1">My PBs</h2>
          <p className="text-sm text-muted-foreground mb-3">Each line shows your best on every day you saved one, including full workouts.</p>
          {data.items.length === 0 ? (
            <Card><Empty title="No PBs yet" hint="Add your first one above. Next time you beat it, update it and watch your line go up." /></Card>
          ) : (
            <ul className="grid sm:grid-cols-2 gap-3 [&>*]:min-w-0" data-testid="quick-list">
              {data.items.map(item => <PbCard key={item.exercise.id} item={item} units={units} onUpdate={() => update(item.exercise.id)} />)}
            </ul>
          )}
        </div>
      </div>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} exercises={data.exercises} categories={data.categories}
        recent={tracked} chosen={exerciseId ? [exerciseId] : []} onPick={(e) => { setPicker(false); choose(e.id) }} />
      <PbCelebration open={!!pbs} achievements={pbs || []} units={units} onClose={() => setPbs(null)} />
    </ProgressFrame>
  )
}

function PbCard({ item, units, onUpdate }) {
  const { exercise: ex, metric, points, best, first, last } = item
  const fmt = (v) => show(metric.kind, v, units, ex.loadMode)
  const chart = points.map(p => ({ day: formatDay(p.date), v: fmt(p.value).num, label: fmt(p.value).text + (p.reps > 1 ? ` × ${p.reps}` : '') }))
  const improved = points.length > 1 && (metric.lowerIsBetter ? last.value < first.value : last.value > first.value)
  const worse = points.length > 1 && (metric.lowerIsBetter ? last.value > first.value : last.value < first.value)
  const diff = points.length > 1 ? Math.abs(fmt(last.value).num - fmt(first.value).num) : 0
  const diffText = metric.kind === 'duration' ? formatDuration(Math.abs(last.value - first.value)) : `${Number(diff.toFixed(2))} ${metric.kind === 'weight' ? units.weight : metric.kind === 'reps' ? 'reps' : units.distance}`
  const gid = `g-${ex.id.replace(/[^a-z0-9]/gi, '')}`
  return (
    <li className="rounded-2xl border border-border bg-card p-4 flex flex-col" data-testid="quick-item">
      <div className="flex items-start gap-3">
        <span className={`h-9 w-9 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${catTint(ex.category)}`} aria-hidden="true">{(ex.category || 'my').slice(0, 2).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate">{ex.name}</div>
          <div className="text-xs text-muted-foreground">Best · {formatDayYear(best.date)}</div>
        </div>
        {improved && <span className="text-xs font-semibold text-success inline-flex items-center gap-1 shrink-0"><TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />{diffText}</span>}
        {worse && <span className="text-xs font-medium text-muted-foreground inline-flex items-center gap-1 shrink-0"><TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />{diffText}</span>}
      </div>
      <div className="font-display text-3xl font-semibold tracking-tight mt-2 tabular-nums" data-testid="quick-best">{fmt(best.value).text}{best.reps > 1 ? <span className="text-lg text-muted-foreground"> × {best.reps}</span> : null}</div>
      {chart.length > 1 ? (
        <div className="h-28 -mx-1 mt-2" role="img" aria-label={`${ex.name}: ${chart.map(c => `${c.day} ${c.label}`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
              <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} /><stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="day" hide /><YAxis hide domain={['dataMin - 1', 'dataMax + 1']} reversed={metric.lowerIsBetter} />
              <Tooltip {...CHART_TOOLTIP} formatter={(v, n, p) => [p.payload.label, 'Best']} />
              <Area type="monotone" dataKey="v" stroke="hsl(var(--primary))" strokeWidth={2.5} fill={`url(#${gid})`} dot={{ r: 3, fill: 'hsl(var(--primary))' }} activeDot={{ r: 5 }} isAnimationActive />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
      {chart.length > 1 && (
        <div className="flex justify-between text-[11px] text-muted-foreground mt-1 tabular-nums" data-testid="quick-range">
          <span>{chart[0].day}: <span className="text-foreground/80">{chart[0].label}</span></span>
          <span>{chart[chart.length - 1].day}: <span className="text-foreground/80">{chart[chart.length - 1].label}</span></span>
        </div>
      )}
      {chart.length > 1 ? null : (
        <p className="text-xs text-muted-foreground mt-2">Your line appears once you've saved a best on two different days.</p>
      )}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
        <Button size="sm" variant="secondary" className="h-9" onClick={onUpdate} data-testid="quick-update">Update my best</Button>
        <Link href={`/portal/progress/exercises/${encodeURIComponent(ex.id)}`} className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5">Details<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
      </div>
    </li>
  )
}
