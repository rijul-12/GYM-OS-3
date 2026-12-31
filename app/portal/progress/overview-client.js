'use client'
import Link from 'next/link'
import { Dumbbell, Flame, Trophy, ListChecks, Plus, ChevronRight, Zap } from 'lucide-react'
import { BarChart, Bar, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts'
import { CHART_TOOLTIP } from '@/lib/chart-theme'
import { Card, Stat, Empty } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { ProgressSettingsButton } from '@/components/progress/progress-settings'
import { RECORD_LABEL, describeRecord, describeImprovement, describeSet, formatDay } from '@/lib/domain/progress/format'

const exHref = (id) => `/portal/progress/exercises/${encodeURIComponent(id)}`

export default function OverviewClient({ data }) {
  if (data?.error) return <ProgressFrame error={data.error} />
  const { stats, prefs, recentWorkouts, recentBests } = data
  const units = prefs.units
  const empty = stats.workouts === 0
  const weekly = stats.weekly.map(w => ({ ...w, label: new Date(`${w.week}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }))

  return (
    <ProgressFrame actions={<ProgressSettingsButton prefs={prefs} />}>
      {empty ? (
        <div className="rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-10 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center mb-4"><Dumbbell className="h-6 w-6" aria-hidden="true" /></div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">Start your strength log</h2>
          <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">Two ways to start, both private to you. Just want to keep your best lifts? Add a quick PB. Track every set? Log a full workout.</p>
          <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
            <Button asChild className="h-11 px-6"><Link href="/portal/progress/quick" data-testid="quick-first"><Zap className="h-4 w-4 mr-1.5" />Add a quick PB</Link></Button>
            <Button asChild variant="outline" className="h-11 px-6"><Link href="/portal/progress/log" data-testid="log-first"><Plus className="h-4 w-4 mr-1.5" />Log a full workout</Link></Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
            <Stat label="Workouts this week" value={stats.thisWeek} hint={`${stats.avgPerWeek} a week on average (last 8 weeks)`} icon={Dumbbell} accent="red" />
            <Stat label="Week streak" value={stats.streakWeeks} hint={stats.streakWeeks === 1 ? 'week in a row with a workout' : 'weeks in a row with a workout'} icon={Flame} accent="orange" />
            <Stat label="Personal bests" value={stats.personalBests} hint="set since you started" icon={Trophy} accent="amber" />
            <Stat label="Exercises tracked" value={stats.exercisesTracked} hint={`${stats.workouts} workout${stats.workouts === 1 ? '' : 's'} logged`} icon={ListChecks} accent="blue" />
          </div>

          <div className="grid lg:grid-cols-5 gap-4">
            <Card className="lg:col-span-3" title="Weekly training" subtitle="Workouts logged each week (last 12 weeks)">
              <div className="h-52" role="img" aria-label={`Workouts per week. This week: ${stats.thisWeek}.`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={CHART_TOOLTIP} cursor={{ fill: 'hsl(var(--muted))' }} labelFormatter={(l) => `Week of ${l}`} formatter={(v) => [v, 'Workouts']} />
                    <Bar dataKey="workouts" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card className="lg:col-span-2" title="Recently improved" subtitle="Personal bests in the last 30 days">
              {stats.recentlyImproved.length === 0 ? <p className="text-sm text-muted-foreground">No new personal bests this month yet. Keep logging. They show up here as soon as you beat a saved record.</p> : (
                <ul className="divide-y divide-border -my-2">
                  {stats.recentlyImproved.map(a => (
                    <li key={a.id}><Link href={exHref(a.exerciseId)} className="flex items-center gap-3 py-2.5 group">
                      <span className="h-8 w-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0"><Trophy className="h-4 w-4" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{a.exerciseName}</span><span className="block text-xs text-muted-foreground truncate">{RECORD_LABEL[a.kind]}: {describeRecord(a.kind, a, units)}</span></span>
                      <span className="text-xs font-semibold text-success tabular-nums shrink-0">{describeImprovement(a.kind, a, units)}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Recent workouts" action={<Link href="/portal/progress/history" className="text-[13px] text-muted-foreground hover:text-foreground inline-flex items-center">All<ChevronRight className="h-4 w-4" /></Link>}>
            <ul className="divide-y divide-border -my-2">
              {recentWorkouts.map(w => (
                <li key={w.id} className="py-3">
                  <div className="text-sm font-medium">{formatDay(w.date)}</div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {w.entries.map(e => {
                      const work = e.sets.filter(s => !s.warmup)
                      const top = work[0] ? describeSet(e.exercise.type, work.reduce((a, b) => ((b.weightKg || 0) > (a.weightKg || 0) ? b : a)), units, e.exercise.loadMode) : ''
                      return <span key={e.entryId} className="text-[13px] text-muted-foreground"><span className="text-foreground/80">{e.exercise.name}</span> · {e.sets.length} set{e.sets.length === 1 ? '' : 's'}{top ? ` · top ${top}` : ''}</span>
                    })}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {recentBests.length === 0 && stats.workouts < 3 && <Empty title="Personal bests appear after your second session" hint="Your first log sets the starting point. Beat it next time and BGM will celebrate it." />}
        </div>
      )}
    </ProgressFrame>
  )
}
