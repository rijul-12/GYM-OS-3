'use client'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Modal, Field, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { createCustomExercise } from '@/actions/db/progress'

const TYPES = [
  ['weight', 'Weight × reps', 'e.g. a machine or free-weight lift'],
  ['bodyweight', 'Bodyweight reps', 'optional added weight'],
  ['assisted', 'Assisted reps', 'assistance weight is recorded'],
  ['time', 'Time', 'e.g. a hold'],
  ['cardio', 'Cardio', 'time and distance'],
  ['distance', 'Distance', 'e.g. a carry or sled'],
]
const LOADS = [['barbell', 'Barbell (total incl. bar)'], ['dumbbell', 'Dumbbells (weight of one)'], ['machine', 'Machine'], ['cable', 'Cable'], ['other', 'Other']]

export function CustomExerciseForm({ open, onClose, categories, equipment, onCreated, defaultCategory }) {
  const [pending, start] = useTransition()
  const [f, setF] = useState({ name: '', category: defaultCategory || 'chest', type: 'weight', equipment: 'machine', loadMode: 'machine', notes: '' })
  const [err, setErr] = useState(null)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const submit = () => start(async () => {
    setErr(null)
    try {
      const res = await createCustomExercise(f)
      if (res?.error) return setErr(res.error)
      toast.success(`${f.name.trim()} added to your exercises`)
      onCreated?.({ id: res.id, name: f.name.trim(), category: f.category, type: f.type, equipment: f.equipment, loadMode: f.type === 'weight' ? f.loadMode : null, custom: true, primary: [] })
      setF(p => ({ ...p, name: '', notes: '' }))
    } catch { setErr('Network error. The exercise was not saved.') }
  })
  return (
    <Modal open={open} onClose={onClose} title="Create your own exercise"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={pending || f.name.trim().length < 2} onClick={submit} data-testid="create-custom-save">{pending ? 'Saving…' : 'Create exercise'}</Button></>}>
      <div className="space-y-4">
        <Field label="Name" error={err}><input autoFocus className={inputClass} maxLength={60} value={f.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Landmine Press" data-testid="custom-name" /></Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Category"><select className={inputClass} value={f.category} onChange={e => set('category', e.target.value)}>{categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
          <Field label="Equipment"><select className={inputClass} value={f.equipment} onChange={e => set('equipment', e.target.value)}>{Object.entries(equipment).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <fieldset>
          <legend className="text-[13px] font-medium text-foreground/80 mb-1.5">How is it measured?</legend>
          <div className="grid sm:grid-cols-2 gap-2">
            {TYPES.map(([k, label, hint]) => (
              <label key={k} className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors ${f.type === k ? 'border-primary bg-primary/5' : 'border-border hover:border-ring/50'}`}>
                <input type="radio" name="type" className="mt-1 accent-[hsl(var(--primary))]" checked={f.type === k} onChange={() => set('type', k)} />
                <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {f.type === 'weight' && <Field label="What weight do you record?"><select className={inputClass} value={f.loadMode} onChange={e => set('loadMode', e.target.value)}>{LOADS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
        <Field label="Notes (optional)" hint="Only you can see this."><textarea className={`${inputClass} h-20 py-2`} maxLength={500} value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  )
}
