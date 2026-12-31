'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Search, Eye, EyeOff, Pencil } from 'lucide-react'
import { Card, Empty, Field, Modal, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { TYPE_LABEL } from '@/lib/domain/progress/format'
import { saveGlobalExercise, setExerciseVisibility } from '@/actions/db/progress'

const BLANK = { id: null, name: '', category: 'chest', type: 'weight', equipment: 'machine', loadMode: 'machine', primary: '', steps: '', tips: '' }

export default function ExercisesAdminClient({ data }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [form, setForm] = useState(null)
  const [pending, start] = useTransition()
  if (data?.error) return <Empty title="Couldn't load the library" hint={data.error} />
  const catLabel = Object.fromEntries(data.categories.map(c => [c.id, c.label]))
  const list = data.exercises.filter(e => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (e) => start(async () => {
    const visible = e.hidden || e.archived
    const res = await setExerciseVisibility(e.id, visible)
    if (res?.error) return toast.error(res.error)
    toast.success(visible ? `${e.name} is visible to members again` : `${e.name} hidden from members. Saved workouts keep it.`); router.refresh()
  })
  const save = () => start(async () => {
    const res = await saveGlobalExercise({ ...form, primary: form.primary.split(','), steps: form.steps, tips: form.tips })
    if (res?.error) return toast.error(res.error)
    toast.success(form.id ? 'Exercise updated' : 'Exercise added for every gym'); setForm(null); router.refresh()
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  return (
    <>
      <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
        <div className="relative w-full sm:w-80"><Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input className={`${inputClass} pl-9`} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} aria-label="Search exercises" /></div>
        <Button onClick={() => setForm(BLANK)} data-testid="admin-add-exercise"><Plus className="h-4 w-4 mr-1" />Add exercise</Button>
      </div>
      <Card title={`${data.exercises.length} exercises`} subtitle="Built-in exercises can be hidden; ones you add can be edited or hidden. Hiding never changes members' saved workouts.">
        <ul className="divide-y divide-border -my-2" data-testid="admin-exercise-list">
          {list.map(e => {
            const off = e.hidden || e.archived
            return (
              <li key={e.id} className={`flex items-center gap-3 py-2.5 ${off ? 'opacity-60' : ''}`}>
                <div className="min-w-0 flex-1"><div className="text-sm font-medium truncate">{e.name}{!e.builtin && <span className="ml-2 text-[11px] text-primary font-semibold">Added</span>}{off && <span className="ml-2 text-[11px] text-muted-foreground">Hidden</span>}</div><div className="text-xs text-muted-foreground">{catLabel[e.category]} · {TYPE_LABEL[e.type]}</div></div>
                {!e.builtin && <Button variant="ghost" size="sm" onClick={() => setForm({ ...BLANK, ...e, primary: (e.primary || []).join(', '), steps: (e.steps || []).join('\n'), tips: (e.tips || []).join('\n') })} aria-label={`Edit ${e.name}`}><Pencil className="h-4 w-4" /></Button>}
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => toggle(e)} aria-label={off ? `Show ${e.name}` : `Hide ${e.name}`} data-testid="admin-toggle-exercise">{off ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</Button>
              </li>
            )
          })}
        </ul>
      </Card>
      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit exercise' : 'Add an exercise for every gym'}
        footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button disabled={pending} onClick={save} data-testid="admin-save-exercise">{pending ? 'Saving…' : 'Save'}</Button></>}>
        {form && <div className="space-y-4">
          <Field label="Name"><input className={inputClass} value={form.name} maxLength={60} onChange={e => set('name', e.target.value)} data-testid="admin-exercise-name" /></Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Category"><select className={inputClass} value={form.category} onChange={e => set('category', e.target.value)}>{data.categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
            <Field label="Measured as"><select className={inputClass} value={form.type} onChange={e => set('type', e.target.value)}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Equipment"><select className={inputClass} value={form.equipment} onChange={e => set('equipment', e.target.value)}>{Object.entries(data.equipment).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            {form.type === 'weight' && <Field label="Weight recorded"><select className={inputClass} value={form.loadMode || 'other'} onChange={e => set('loadMode', e.target.value)}><option value="barbell">Barbell (incl. bar)</option><option value="dumbbell">One dumbbell</option><option value="machine">Machine</option><option value="cable">Cable</option><option value="other">Other</option></select></Field>}
          </div>
          <Field label="Main muscles" hint="Separate with commas"><input className={inputClass} value={form.primary} onChange={e => set('primary', e.target.value)} /></Field>
          <Field label="Steps" hint="One per line"><textarea className={`${inputClass} h-24 py-2`} value={form.steps} onChange={e => set('steps', e.target.value)} /></Field>
          <Field label="Tips" hint="One per line"><textarea className={`${inputClass} h-20 py-2`} value={form.tips} onChange={e => set('tips', e.target.value)} /></Field>
        </div>}
      </Modal>
    </>
  )
}
