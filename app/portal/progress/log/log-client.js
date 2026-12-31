'use client'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Trash2, Copy, X, CalendarDays, Info } from 'lucide-react'
import { Card, Empty, Field, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { ProgressFrame } from '@/components/progress/progress-frame'
import { ExercisePicker } from '@/components/progress/exercise-picker'
import { CustomExerciseForm } from '@/components/progress/custom-exercise-form'
import { PbCelebration } from '@/components/progress/pb-celebration'
import { describeSet, setToForm, weightHint, formatDay } from '@/lib/domain/progress/format'
import { saveWorkout } from '@/actions/db/progress'

const DRAFT_KEY = 'bgm-progress-draft-v1'
const rid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '') : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`)
const sid = () => `s${Math.random().toString(36).slice(2, 10)}`
const BLANK = { warmup: false, weight: '', reps: '', rpe: '', added: '', assist: '', duration: '', distance: '' }

// Input columns per exercise type: [field, label, inputMode, placeholder]
function columns(type, units) {
  const w = units.weight, d = units.distance
  switch (type) {
    case 'weight': return [['weight', w, 'decimal', '0'], ['reps', 'Reps', 'numeric', '0']]
    case 'bodyweight': return [['reps', 'Reps', 'numeric', '0'], ['added', `+${w}`, 'decimal', 'opt.']]
    case 'assisted': return [['assist', `Assist ${w}`, 'decimal', '0'], ['reps', 'Reps', 'numeric', '0']]
    case 'time': return [['duration', 'Time', 'text', 'm:ss']]
    case 'cardio': return [['duration', 'Time', 'text', 'mm:ss'], ['distance', d, 'decimal', 'opt.']]
    case 'distance': return [['distance', d, 'decimal', '0'], ['weight', `${w} opt.`, 'decimal', '']]
    default: return []
  }
}

function fromExisting(w, units) {
  return w.entries.map(e => ({ key: sid(), exerciseId: e.exerciseId, exercise: e.exercise, note: e.note || '', showRpe: e.sets.some(s => s.rpe), sets: e.sets.map(s => setToForm(e.exercise.type, s, units)) }))
}

export default function LogClient({ boot, existing, startExercise }) {
  const router = useRouter()
  const editing = existing?.workout || null
  const failed = boot?.error || existing?.error
  const units = boot?.prefs?.units || { weight: 'kg', distance: 'km' }
  const [exercises, setExercises] = useState(boot?.exercises || [])
  const byId = useMemo(() => new Map(exercises.map(e => [e.id, e])), [exercises])
  const [date, setDate] = useState(editing?.date || boot?.todayKey || '')
  const [entries, setEntries] = useState(() => (editing ? fromExisting(editing, units) : []))
  const [note, setNote] = useState(editing?.note || '')
  const [requestId, setRequestId] = useState(null)
  const [picker, setPicker] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(null)
  const [pbs, setPbs] = useState(null)
  const [pending, start] = useTransition()
  const restored = useRef(false)

  // New workouts keep a draft on this device so nothing is lost if the connection drops.
  useEffect(() => {
    if (editing || failed || restored.current) return
    restored.current = true
    let draft = null
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') } catch { }
    if (draft?.entries?.length) {
      setEntries(draft.entries); setDate(draft.date || boot.todayKey); setNote(draft.note || ''); setRequestId(draft.requestId || rid())
      toast('Restored your unsaved workout', { description: 'Sets you entered earlier are back.' })
    } else setRequestId(rid())
    const first = startExercise && byId.get(startExercise)
    if (first && !(draft?.entries || []).some(e => e.exerciseId === first.id)) addExercise(first)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (editing || failed || !restored.current) return
    try {
      if (entries.length) localStorage.setItem(DRAFT_KEY, JSON.stringify({ entries, date, note, requestId }))
      else localStorage.removeItem(DRAFT_KEY)
    } catch { }
  }, [entries, date, note, requestId, editing, failed])

  if (failed) return <ProgressFrame title="Log workout" error={failed} />

  function addExercise(e) {
    setEntries(list => {
      if (list.some(x => x.exerciseId === e.id)) { toast(`${e.name} is already in this workout`); return list }
      return [...list, { key: sid(), exerciseId: e.id, exercise: { name: e.name, type: e.type, loadMode: e.loadMode || null, category: e.category }, note: '', showRpe: false, sets: [{ ...BLANK, id: sid() }] }]
    })
    setPicker(false)
  }
  const update = (key, fn) => setEntries(list => list.map(x => (x.key === key ? fn(x) : x)))
  const setField = (key, i, field, value) => update(key, x => ({ ...x, sets: x.sets.map((s, j) => (j === i ? { ...s, [field]: value } : s)) }))
  const addSet = (key) => update(key, x => {
    const prev = x.sets[x.sets.length - 1] || BLANK
    return { ...x, sets: [...x.sets, { ...prev, id: sid(), warmup: false }] }
  })
  const removeSet = (key, i) => update(key, x => ({ ...x, sets: x.sets.filter((_, j) => j !== i) }))
  const copyLast = (key) => update(key, x => {
    const last = boot.last[x.exerciseId]
    return last ? { ...x, sets: last.sets.map(s => ({ ...setToForm(x.exercise.type, s, units), id: sid() })) } : x
  })

  const save = () => start(async () => {
    setError(null)
    const payload = {
      date, note, units, requestId,
      ...(editing ? { id: editing.id, version: editing.version, ...(editing.quick ? { quick: true } : {}) } : {}),
      entries: entries.map(e => ({ exerciseId: e.exerciseId, note: e.note, sets: e.sets.map(s => ({ ...s })) })),
    }
    try {
      const res = await saveWorkout(payload)
      if (res?.error) { setError(res.error); toast.error(res.error); return }
      if (!editing) { try { localStorage.removeItem(DRAFT_KEY) } catch { } }
      if (res.achievements?.length) { setPbs(res.achievements); return }
      toast.success(res.duplicate ? 'Already saved' : editing ? 'Workout updated' : 'Workout saved')
      router.push('/portal/progress'); router.refresh()
    } catch {
      toast.error('Not saved: no connection.', { description: editing ? 'Please try again.' : 'Your sets are kept on this phone. Try again when you are back online.' })
    }
  })

  const totalSets = entries.reduce((n, e) => n + e.sets.length, 0)

  return (
    <ProgressFrame title={editing ? 'Edit workout' : 'Log workout'}>
      <div className="max-w-3xl mx-auto space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Workout date">
            <div className="relative"><CalendarDays className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" aria-hidden="true" />
              <input type="date" className={`${inputClass} pl-9 w-auto`} value={date} max={boot.todayKey} onChange={e => setDate(e.target.value)} data-testid="workout-date" /></div>
          </Field>
          {boot.planned?.length > 0 && !editing && <div className="text-[13px] text-muted-foreground pb-3">Today's plan: <span className="text-foreground font-medium">{boot.planned.join(' + ')}</span></div>}
        </div>

        {entries.length === 0 && (
          <Empty title="Add your first exercise" hint="Pick an exercise, then record each set as you finish it. Your sets are kept on this phone until you save.">
            <Button className="h-11" onClick={() => setPicker(true)} data-testid="add-exercise-empty"><Plus className="h-4 w-4 mr-1.5" />Add exercise</Button>
          </Empty>
        )}

        {entries.map(e => {
          const cols = columns(e.exercise.type, units)
          const last = boot.last[e.exerciseId]
          const hint = e.exercise.type === 'weight' || e.exercise.type === 'distance' ? weightHint(e.exercise.loadMode) : e.exercise.type === 'assisted' ? 'Assistance weight from the machine (less = harder)' : e.exercise.type === 'bodyweight' ? 'Add weight only if you used a belt, vest or dumbbell' : null
          const grid = { gridTemplateColumns: `2.25rem repeat(${cols.length + (e.showRpe ? 1 : 0)}, minmax(0, 1fr)) 2.25rem` }
          return (
            <Card key={e.key} className="!p-3 sm:!p-4">
              <div className="flex items-start justify-between gap-2 mb-2" data-testid="log-entry">
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold truncate">{e.exercise.name}</h3>
                  {hint && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><Info className="h-3 w-3 shrink-0" aria-hidden="true" />{hint}</p>}
                  {last && <p className="text-xs text-muted-foreground mt-1">Last time ({formatDay(last.date)}): {last.sets.filter(s => !s.warmup).slice(0, 4).map(s => describeSet(e.exercise.type, s, units, e.exercise.loadMode)).join(', ')}</p>}
                </div>
                <button type="button" onClick={() => setEntries(l => l.filter(x => x.key !== e.key))} aria-label={`Remove ${e.exercise.name}`} className="h-9 w-9 -mr-1 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"><X className="h-4 w-4" /></button>
              </div>

              <div className="grid gap-1.5 items-center text-[11px] font-medium text-muted-foreground uppercase tracking-wide px-0.5 mb-1" style={grid}>
                <span>Set</span>{cols.map(([k, label]) => <span key={k} className="truncate">{label}</span>)}{e.showRpe && <span>RPE</span>}<span />
              </div>
              <ol className="space-y-1.5">
                {e.sets.map((s, i) => (
                  <li key={s.id} className="grid gap-1.5 items-center" style={grid} data-testid="set-row">
                    <button type="button" onClick={() => setField(e.key, i, 'warmup', !s.warmup)} title="Tap to mark as a warm-up set (warm-ups don't count towards personal bests)"
                      aria-label={`Set ${i + 1}${s.warmup ? ', warm-up' : ''}. Toggle warm-up`} aria-pressed={s.warmup}
                      className={`h-11 rounded-lg text-sm font-semibold tabular-nums border transition-colors ${s.warmup ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'border-border bg-muted/40'}`}>{s.warmup ? 'W' : i + 1}</button>
                    {cols.map(([k, label, mode, ph]) => (
                      <input key={k} className={`${inputClass} px-2 text-center tabular-nums`} inputMode={mode} enterKeyHint="next" autoComplete="off" placeholder={ph}
                        aria-label={`Set ${i + 1} ${label}`} value={s[k] ?? ''} onChange={ev => setField(e.key, i, k, ev.target.value)} data-testid={`set-${k}`} />
                    ))}
                    {e.showRpe && <input className={`${inputClass} px-2 text-center`} inputMode="decimal" placeholder="1–10" aria-label={`Set ${i + 1} effort (RPE 1 to 10)`} value={s.rpe ?? ''} onChange={ev => setField(e.key, i, 'rpe', ev.target.value)} />}
                    <button type="button" onClick={() => removeSet(e.key, i)} disabled={e.sets.length === 1} aria-label={`Remove set ${i + 1}`} className="h-11 w-9 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2 mt-3">
                <Button variant="secondary" size="sm" className="h-10" onClick={() => addSet(e.key)} data-testid="add-set"><Plus className="h-4 w-4 mr-1" />Set</Button>
                {last && <Button variant="ghost" size="sm" className="h-10" onClick={() => copyLast(e.key)} data-testid="copy-last"><Copy className="h-4 w-4 mr-1" />Same as last time</Button>}
                <Button variant="ghost" size="sm" className="h-10 text-muted-foreground" onClick={() => update(e.key, x => ({ ...x, showRpe: !x.showRpe }))}>{e.showRpe ? 'Hide effort' : 'Add effort (RPE)'}</Button>
              </div>
              <input className={`${inputClass} mt-3 h-10`} placeholder="Note for this exercise (optional)" maxLength={500} value={e.note} onChange={ev => update(e.key, x => ({ ...x, note: ev.target.value }))} aria-label={`Note for ${e.exercise.name}`} />
            </Card>
          )
        })}

        {entries.length > 0 && (
          <>
            <Button variant="outline" className="w-full h-12 border-dashed" onClick={() => setPicker(true)} data-testid="add-exercise"><Plus className="h-4 w-4 mr-1.5" />Add exercise</Button>
            <Field label="Workout note (optional)"><textarea className={`${inputClass} h-20 py-2`} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive" data-testid="log-error">{error}</p>}
        {entries.length > 0 && (
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 pt-2">
            <Button className="w-full h-12 shadow-lg" disabled={pending || !requestId && !editing} onClick={save} data-testid="save-workout">
              {pending ? 'Saving…' : `${editing ? 'Save changes' : 'Save workout'} · ${entries.length} exercise${entries.length === 1 ? '' : 's'}, ${totalSets} set${totalSets === 1 ? '' : 's'}`}
            </Button>
          </div>
        )}
      </div>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} exercises={exercises} categories={boot.categories} recent={boot.recent} planned={boot.planned} chosen={entries.map(e => e.exerciseId)} onPick={addExercise} onCreate={() => { setPicker(false); setCreating(true) }} />
      <CustomExerciseForm open={creating} onClose={() => setCreating(false)} categories={boot.categories} equipment={boot.equipment}
        onCreated={(ex) => { setExercises(l => [...l, ex]); setCreating(false); addExercise(ex) }} />
      <PbCelebration open={!!pbs} achievements={pbs || []} units={units} onClose={() => { setPbs(null); router.push('/portal/progress'); router.refresh() }} />
    </ProgressFrame>
  )
}
