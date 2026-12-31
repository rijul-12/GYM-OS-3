'use client'
import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Trophy, TrendingUp, Info, AlertTriangle, ShieldCheck, ListOrdered, Lightbulb, ArrowLeft, Archive } from 'lucide-react'
import { LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts'
import { CHART_TOOLTIP } from '@/lib/chart-theme'
import { Card, Empty, Modal } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { catTint } from '@/components/progress/category-tint'
import { RECORD_LABEL, HEADLINE, TYPE_LABEL, describeRecord, formatDayYear, formatDuration, formatDay } from '@/lib/domain/progress/format'
import { fromKg, fromMeters } from '@/lib/domain/progress/units'
import { addDaysToKey } from '@/lib/domain/dates'
import { archiveCustomExercise } from '@/actions/db/progress'

const RANGES = [['7d', 7], ['30d', 30], ['90d', 90], ['6m', 182], ['1y', 365], ['All', null]]

function metricsFor(type, units) {
  const w = (v) => fromKg(v, units.weight), d = (v) => fromMeters(v, units.distance), m = (v) => Math.round(v / 6) / 10
  const W = units.weight, D = units.distance
  return {
    weight: [['topWeight', 'Top working weight', W, w, 'max_weight'], ['e1rm', 'Estimated 1RM', W, w, 'e1rm'], ['topReps', 'Reps at top weight', 'reps', (v) => v, null]],
    bodyweight: [['maxReps', 'Best set (reps)', 'reps', (v) => v, 'max_reps']],
    assisted: [['minAssist', 'Assistance used (lower is better)', W, w, 'least_assist'], ['maxReps', 'Best set (reps)', 'reps', (v) => v, null]],
    time: [['maxDuration', 'Longest time', 'min', m, 'max_duration']],
    cardio: [['maxDistance', 'Distance', D, d, 'max_distance'], ['maxDuration', 'Time', 'min', m, 'max_duration']],
    distance: [['maxDistance', 'Distance', D, d, 'max_distance']],
  }[type] || []
}

function Section({ icon: Icon, title, items, tone = '' }) {
  if (!items?.length) return null
  return (
    <div>
      <h3 className="text-[13px] font-semibold flex items-center gap-1.5 mb-2"><Icon className={`h-4 w-4 ${tone}`} aria-hidden="true" />{title}</h3>
      <ul className="space-y-1.5 text-sm text-foreground/85">{items.map((t, i) => <li key={i} className="flex gap-2"><span className="text-muted-foreground" aria-hidden="true">•</span><span>{t}</span></li>)}</ul>
    </div>
  )
}

export default function ExerciseClient({ data }) {
  const router = useRouter()
  const [range, setRange] = useState('90d')
  const [metricIdx, setMetricIdx] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [pending, start] = useTransition()
  const ex = data?.exercise
  const units = data?.prefs?.units || { weight: 'kg', distance: 'km' }
  const metrics = useMemo(() => (ex ? metricsFor(ex.type, units) : []), [ex, units.weight, units.distance]) // eslint-disable-line react-hooks/exhaustive-deps
  if (data?.error) return <ProgressFrame title="Exercise" error={data.error} />

  const [key, label, unit, conv, pbKind] = metrics[metricIdx] || metrics[0] || []
  const days = RANGES.find(r => r[0] === range)?.[1]
  const from = days ? addDaysToKey(data.todayKey, -days) : null
  const pbDates = new Set(data.achievements.filter(a => a.kind === pbKind).map(a => a.date))
  const points = data.series.filter(p => p[key] !== undefined && (!from || p.date >= from)).map(p => ({ date: p.date, label: formatDay(p.date), value: conv(p[key]), raw: p[key], pb: pbDates.has(p.date), sets: p.sets }))
  const last = data.series[data.series.length - 1], prev = data.series[data.series.length - 2]
  const each = ex.loadMode === 'dumbbell' ? ' each' : ''
  const fmt = (k, v) => (v === undefined ? '—' : ['topWeight', 'e1rm', 'minAssist'].includes(k) ? `${fromKg(v, units.weight)} ${units.weight}${each}` : k === 'maxDuration' ? formatDuration(v) : k === 'maxDistance' ? `${fromMeters(v, units.distance)} ${units.distance}` : `${v} reps`)
  const headline = (HEADLINE[ex.type] || []).filter(k => data.records[k])

  const archive = () => start(async () => {
    const res = await archiveCustomExercise(ex.id)
    if (res?.error) return toast.error(res.error)
    toast.success('Exercise removed from your list. Saved workouts keep it.'); router.push('/portal/progress/exercises')
  })

  return (
    <ProgressFrame title={ex.name}>
      <Link href="/portal/progress/exercises" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground mb-3"><ArrowLeft className="h-4 w-4" />All exercises</Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className={`h-12 w-12 rounded-2xl flex items-center justify-center text-sm font-bold shrink-0 ${catTint(ex.category)}`} aria-hidden="true">{ex.category.slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold tracking-tight" data-testid="exercise-name">{ex.name}</h2>
            <p className="text-[13px] text-muted-foreground">{[ex.scope === 'member' ? 'Your exercise' : null, TYPE_LABEL[ex.type], (ex.primary || []).join(', ')].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {ex.scope === 'member' && <Button variant="ghost" size="sm" className="h-10 text-muted-foreground" onClick={() => setConfirm(true)}><Archive className="h-4 w-4 mr-1" />Remove</Button>}
          <Button asChild className="h-10"><Link href={`/portal/progress/log?exercise=${encodeURIComponent(ex.id)}`} data-testid="log-this"><Plus className="h-4 w-4 mr-1" />Log this</Link></Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 [&>*]:min-w-0">
        <div className="lg:col-span-2 space-y-4">
          {data.series.length === 0 ? (
            <Empty title="No sets logged for this exercise yet" hint="Log it once and your progress chart and personal bests will start here." />
          ) : (
            <>
              {headline.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-3" data-testid="exercise-records">
                  {headline.map(k => (
                    <div key={k} className="rounded-xl border border-border bg-gradient-to-br from-amber-500/[0.07] to-transparent p-4">
                      <div className="text-[13px] text-muted-foreground flex items-center gap-1.5"><Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />{RECORD_LABEL[k]}</div>
                      <div className="font-display text-xl font-semibold mt-1 tabular-nums">{describeRecord(k, data.records[k], units, ex.loadMode)}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{formatDayYear(data.records[k].date)}{k === 'e1rm' ? ' · calculated from a working set, not a tested max' : ''}</div>
                    </div>
                  ))}
                </div>
              )}
              <Card title={label} subtitle={`Best of each workout${unit ? `, in ${unit}` : ''}. Amber dots mark personal bests.`}
                action={metrics.length > 1 && <select className="h-9 rounded-lg border border-input bg-background px-2 text-[13px]" value={metricIdx} onChange={e => setMetricIdx(Number(e.target.value))} aria-label="Chart measure">{metrics.map((m, i) => <option key={m[0]} value={i}>{m[1]}</option>)}</select>}>
                <div className="flex gap-1 mb-3 flex-wrap" role="group" aria-label="Date range">
                  {RANGES.map(([r]) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} className={`h-8 px-2.5 rounded-md text-xs font-medium ${range === r ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent'}`}>{r}</button>)}
                </div>
                {points.length === 0 ? <p className="text-sm text-muted-foreground py-10 text-center">No workouts in this range. Try a longer one.</p> : (
                  <div className="h-60" role="img" aria-label={`${label} over time. Latest: ${fmt(key, points[points.length - 1].raw)}.`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={points} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} minTickGap={20} />
                        <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} width={44} />
                        <Tooltip contentStyle={CHART_TOOLTIP} formatter={(_v, _n, item) => [fmt(key, item.payload.raw) + (item.payload.pb ? '  ★ personal best' : ''), label]} labelFormatter={(_l, p) => (p?.[0] ? formatDayYear(p[0].payload.date) : '')} />
                        <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2.5} isAnimationActive
                          dot={(p) => <circle key={p.index} cx={p.cx} cy={p.cy} r={p.payload.pb ? 5 : 3} fill={p.payload.pb ? '#f59e0b' : 'hsl(var(--primary))'} stroke="hsl(var(--card))" strokeWidth={1.5} />} activeDot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                {last && prev && <p className="text-[13px] text-muted-foreground mt-3" data-testid="compare">Last workout ({formatDay(last.date)}): <span className="text-foreground font-medium">{fmt(key, last[key])}</span> · previous ({formatDay(prev.date)}): {fmt(key, prev[key])}</p>}
              </Card>
            </>
          )}

          <Card title="Improve your performance" subtitle="Based only on the sets you've saved">
            {data.insights.length === 0 ? <p className="text-sm text-muted-foreground">Log this exercise and insights from your own records will appear here.</p> : (
              <ul className="space-y-2" data-testid="insights">{data.insights.map((i, n) => (
                <li key={n} className={`flex gap-2.5 rounded-lg p-3 text-sm ${i.tone === 'good' ? 'bg-success/10' : 'bg-muted/60'}`}>
                  {i.tone === 'good' ? <TrendingUp className="h-4 w-4 text-success shrink-0 mt-0.5" aria-hidden="true" /> : <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />}<span>{i.text}</span>
                </li>))}</ul>
            )}
          </Card>
        </div>

        <Card title="How to do it" className="h-fit">
          <div className="space-y-5">
            {(ex.primary?.length > 0 || ex.secondary?.length > 0) && (
              <dl className="text-sm grid grid-cols-[auto,1fr] gap-x-3 gap-y-1.5">
                {ex.primary?.length > 0 && <><dt className="text-muted-foreground">Main muscles</dt><dd className="font-medium">{ex.primary.join(', ')}</dd></>}
                {ex.secondary?.length > 0 && <><dt className="text-muted-foreground">Also works</dt><dd>{ex.secondary.join(', ')}</dd></>}
              </dl>
            )}
            <Section icon={ListOrdered} title="Steps" items={ex.steps} />
            <Section icon={AlertTriangle} title="Common mistakes" items={ex.mistakes} tone="text-warning" />
            <Section icon={Lightbulb} title="Tips" items={ex.tips} tone="text-amber-500" />
            <Section icon={ShieldCheck} title="Safety" items={ex.safety} tone="text-success" />
            {ex.notes && <p className="text-sm text-foreground/85 whitespace-pre-line">{ex.notes}</p>}
            <p className="text-xs text-muted-foreground border-t border-border pt-3">General guidance, not medical advice. Ask a trainer at your gym to check your form, and stop if anything hurts.</p>
          </div>
        </Card>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Remove ${ex.name}?`}
        footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="destructive" disabled={pending} onClick={archive}>Remove</Button></>}>
        <p className="text-sm text-muted-foreground">It disappears from your exercise list. Workouts you already saved with it, and their personal bests, are kept.</p>
      </Modal>
    </ProgressFrame>
  )
}
