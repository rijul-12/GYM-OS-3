'use client'
import { useEffect, useState } from 'react'
import { Lock, Trophy } from 'lucide-react'
import { Card } from '@/components/ui-kit'
import { getSharedMemberProgress } from '@/actions/db/progress'
import { RECORD_LABEL, HEADLINE, describeRecord, describeSet, formatDay } from '@/lib/domain/progress/format'

/** Read-only BGM Progress for one assigned member, only if they chose to share it. */
export function TrainerSharedProgress({ memberId, memberName }) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let live = true
    setState({ loading: true })
    getSharedMemberProgress(memberId).then(r => { if (live) setState(r || {}) }).catch(() => { if (live) setState({ error: 'Could not load.' }) })
    return () => { live = false }
  }, [memberId])
  if (state.loading) return <Card title="BGM Progress"><div className="h-20 skeleton rounded-lg" /></Card>
  if (state.error) return state.error.includes('not available') ? null : <Card title="BGM Progress"><p className="text-sm text-muted-foreground">{state.error}</p></Card>
  if (!state.shared) return (
    <Card title="BGM Progress">
      <div className="flex gap-3 text-sm text-muted-foreground" data-testid="not-shared"><Lock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />{memberName || 'This member'} hasn't shared their workout log with you. Members choose this in BGM Progress → Settings.</div>
    </Card>
  )
  const units = state.prefs.units
  return (
    <Card title={`${memberName}'s BGM Progress`} subtitle="Shared by the member · read-only">
      <div className="grid grid-cols-3 gap-2 text-center mb-4" data-testid="trainer-progress-shared">
        {[['Workouts', state.stats.workouts], ['This week', state.stats.thisWeek], ['Personal bests', state.stats.personalBests]].map(([l, v]) => <div key={l} className="rounded-lg bg-muted/50 p-2.5"><div className="text-lg font-semibold tabular-nums">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>)}
      </div>
      {state.records.length > 0 && <div className="mb-4"><h3 className="text-[13px] font-semibold mb-1.5">Current bests</h3><ul className="text-[13px] space-y-1">{state.records.slice(0, 12).map(r => { const k = (HEADLINE[r.type] || []).find(x => r.records[x]); return k ? <li key={r.id} className="flex justify-between gap-3"><span className="truncate">{r.exerciseName}</span><span className="text-muted-foreground shrink-0"><Trophy className="h-3 w-3 inline text-amber-500 mr-1" aria-hidden="true" />{describeRecord(k, r.records[k], units)}</span></li> : null })}</ul></div>}
      <h3 className="text-[13px] font-semibold mb-1.5">Recent workouts</h3>
      {state.recentWorkouts.length === 0 ? <p className="text-sm text-muted-foreground">Nothing logged yet.</p> : (
        <ul className="divide-y divide-border text-[13px]">{state.recentWorkouts.map(w => <li key={w.id} className="py-2"><div className="font-medium">{formatDay(w.date)}</div>{w.entries.map(e => <div key={e.entryId} className="text-muted-foreground">{e.exercise.name}: {e.sets.filter(s => !s.warmup).map(s => describeSet(e.exercise.type, s, units, e.exercise.loadMode)).join(', ')}</div>)}</li>)}</ul>
      )}
      <p className="text-[11px] text-muted-foreground mt-3">{RECORD_LABEL.e1rm} values are estimates.</p>
    </Card>
  )
}
