'use client'
import Link from 'next/link'
import { Trophy, ChevronRight } from 'lucide-react'
import { Card, Empty } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { catTint } from '@/components/progress/category-tint'
import { CATEGORIES } from '@/lib/domain/progress/library'
import { RECORD_LABEL, HEADLINE, describeRecord, describeImprovement, formatDayYear } from '@/lib/domain/progress/format'

export default function RecordsClient({ data }) {
  if (data?.error) return <ProgressFrame title="Personal bests" error={data.error} />
  const units = data.prefs.units
  if (!data.records.length) return (
    <ProgressFrame title="Personal bests">
      <Empty title="No personal bests yet" hint="Your best sets are worked out from the workouts you save. Log a workout to start.">
        <Button asChild><Link href="/portal/progress/log">Log a workout</Link></Button>
      </Empty>
    </ProgressFrame>
  )
  const groups = [...CATEGORIES, { id: null, label: 'Your exercises' }].map(c => ({ ...c, items: data.records.filter(r => (c.id ? r.category === c.id : !r.category)).sort((a, b) => a.exerciseName.localeCompare(b.exerciseName)) })).filter(g => g.items.length)

  return (
    <ProgressFrame title="Personal bests">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 [&>*]:min-w-0">
        <div className="lg:col-span-2 space-y-4">
          {groups.map(g => (
            <Card key={String(g.id)} title={g.label}>
              <ul className="divide-y divide-border -my-2" data-testid="records-list">
                {g.items.map(r => {
                  const kinds = (HEADLINE[r.type] || []).filter(k => r.records[k])
                  return (
                    <li key={r.id}><Link href={`/portal/progress/exercises/${encodeURIComponent(r.exerciseId)}`} className="flex items-center gap-3 py-3 group">
                      <span className={`h-9 w-9 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${catTint(r.category)}`} aria-hidden="true">{(r.category || 'my').slice(0, 2).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold truncate">{r.exerciseName}</span>
                        {kinds.map(k => <span key={k} className="block text-xs text-muted-foreground">{RECORD_LABEL[k]}: <span className="text-foreground/85 font-medium">{describeRecord(k, r.records[k], units, r.loadMode)}</span> · {formatDayYear(r.records[k].date)}</span>)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                    </Link></li>
                  )
                })}
              </ul>
            </Card>
          ))}
        </div>
        <Card title="Timeline" subtitle="Every time you beat a saved record" className="h-fit">
          {data.achievements.length === 0 ? <p className="text-sm text-muted-foreground">Your first log of an exercise sets the starting point. Beat it in a later workout and it appears here.</p> : (
            <ol className="relative border-l border-border ml-2 space-y-4" data-testid="pb-timeline">
              {data.achievements.map(a => (
                <li key={a.id} className="ml-4">
                  <span className="absolute -left-[7px] mt-1 h-3.5 w-3.5 rounded-full bg-amber-500 ring-4 ring-card" aria-hidden="true" />
                  <div className="text-xs text-muted-foreground">{formatDayYear(a.date)}</div>
                  <div className="text-sm font-medium">{a.exerciseName}</div>
                  <div className="text-xs text-muted-foreground"><Trophy className="h-3 w-3 inline text-amber-500 mr-1" aria-hidden="true" />{RECORD_LABEL[a.kind]}: {describeRecord(a.kind, a, units)} <span className="text-success font-medium">({describeImprovement(a.kind, a, units)})</span></div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </ProgressFrame>
  )
}
