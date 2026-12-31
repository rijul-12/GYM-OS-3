'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Pencil, Trash2, Zap } from 'lucide-react'
import { Card, Empty, Modal } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { describeSet, formatDay } from '@/lib/domain/progress/format'
import { deleteWorkout } from '@/actions/db/progress'

export default function HistoryClient({ data }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(null)
  const [pending, start] = useTransition()
  if (data?.error) return <ProgressFrame title="Workout history" error={data.error} />
  const units = data.prefs.units
  const months = []
  for (const s of data.sessions) {
    const m = s.date.slice(0, 7)
    if (months[months.length - 1]?.key !== m) months.push({ key: m, label: new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }), items: [] })
    months[months.length - 1].items.push(s)
  }
  const remove = () => start(async () => {
    try {
      const res = await deleteWorkout(confirm.id, confirm.version)
      if (res?.error) return toast.error(res.error)
      toast.success('Workout deleted. Personal bests were recalculated.'); setConfirm(null); router.refresh()
    } catch { toast.error('Network error. Nothing was deleted.') }
  })

  return (
    <ProgressFrame title="Workout history">
      {data.sessions.length === 0 ? (
        <Empty title="No workouts yet" hint="Workouts you log appear here, newest first."><Button asChild><Link href="/portal/progress/log">Log a workout</Link></Button></Empty>
      ) : (
        <div className="max-w-3xl space-y-6">
          {months.map(m => (
            <section key={m.key}>
              <h2 className="text-[13px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">{m.label}</h2>
              <div className="space-y-2.5">
                {m.items.map(s => (
                  <Card key={s.id} className="!p-4">
                    <div className="flex items-start justify-between gap-3" data-testid="history-item">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">{formatDay(s.date)}</div>
                        <div className="text-xs text-muted-foreground">{s.quick ? <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium"><Zap className="h-3 w-3" aria-hidden="true" />Quick PB</span> : <>{s.entries.length} exercise{s.entries.length === 1 ? '' : 's'} · {s.entries.reduce((n, e) => n + e.sets.length, 0)} sets</>}</div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Button asChild variant="ghost" size="sm" className="h-9"><Link href={`/portal/progress/log?id=${s.id}`} aria-label={`Edit workout on ${formatDay(s.date)}`} data-testid="edit-workout"><Pencil className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Edit</span></Link></Button>
                        <Button variant="ghost" size="sm" className="h-9 text-muted-foreground hover:text-destructive" onClick={() => setConfirm(s)} aria-label={`Delete workout on ${formatDay(s.date)}`} data-testid="delete-workout"><Trash2 className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Delete</span></Button>
                      </div>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {s.entries.map(e => (
                        <li key={e.entryId} className="text-[13px]">
                          <Link href={`/portal/progress/exercises/${encodeURIComponent(e.exerciseId)}`} className="font-medium hover:underline">{e.exercise.name}</Link>
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                            {e.sets.map((x, i) => <span key={x.id} className="tabular-nums">{x.warmup ? 'W' : i + 1 - e.sets.slice(0, i).filter(y => y.warmup).length}: {describeSet(e.exercise.type, x, units, e.exercise.loadMode)}{x.rpe ? ` @${x.rpe}` : ''}</span>)}
                          </div>
                          {e.note && <div className="text-xs text-muted-foreground italic mt-0.5">{e.note}</div>}
                        </li>
                      ))}
                    </ul>
                    {s.note && <p className="text-xs text-muted-foreground mt-3 border-t border-border pt-2">{s.note}</p>}
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Delete this workout?"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="destructive" disabled={pending} onClick={remove} data-testid="confirm-delete">{pending ? 'Deleting…' : 'Delete workout'}</Button></>}>
        <p className="text-sm text-muted-foreground">{confirm ? `${formatDay(confirm.date)} · ${confirm.entries.length} exercise${confirm.entries.length === 1 ? '' : 's'}.` : ''} This can't be undone. Personal bests that came from this workout are recalculated from your other workouts.</p>
      </Modal>
    </ProgressFrame>
  )
}
