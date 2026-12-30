'use client'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, inputClass } from '@/components/ui-kit'
import { setFeatureFlag } from '@/actions/db/ops'

const MODE_LABEL = { on: 'On for all gyms', off: 'Off for all gyms', some: 'Only selected gyms' }

export default function FlagsClient({ initial }) {
  const [flags, setFlags] = useState(initial)
  if (!flags.length) return <Card><p className="text-sm text-muted-foreground">No feature flags are defined.</p></Card>
  return (
    <div className="space-y-4">
      {flags.map(f => <FlagCard key={f.key} flag={f} onSaved={(nf) => setFlags(fs => fs.map(x => x.key === nf.key ? { ...x, ...nf } : x))} />)}
      <p className="text-xs text-muted-foreground">Turning a feature off only hides it. It never deletes data, and it never changes who is allowed to see what.</p>
    </div>
  )
}

function FlagCard({ flag, onSaved }) {
  const [mode, setMode] = useState(flag.mode)
  const [gyms, setGyms] = useState(flag.gyms.join(', '))
  const [pending, start] = useTransition()
  const dirty = mode !== flag.mode || (mode === 'some' && gyms.split(/[\s,]+/).filter(Boolean).map(g => g.toUpperCase()).join(',') !== flag.gyms.join(','))
  const save = () => start(async () => {
    const res = await setFeatureFlag(flag.key, mode, gyms)
    if (res?.success) { onSaved(res.flag); setGyms(res.flag.gyms.join(', ')); toast.success(`${flag.label}: ${MODE_LABEL[res.flag.mode].toLowerCase()}`) }
    else toast.error(res?.error || 'Could not save.')
  })
  return (
    <div data-testid={`flag-${flag.key}`}><Card>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">{flag.label}</h3>
            <span className={`text-[11px] rounded-full px-2 py-0.5 ${flag.mode === 'on' ? 'bg-success/15 text-success' : flag.mode === 'off' ? 'bg-destructive/15 text-destructive' : 'bg-warning/15 text-warning'}`}>{flag.mode === 'some' ? `${flag.gyms.length} gym${flag.gyms.length === 1 ? '' : 's'}` : flag.mode === 'on' ? 'On' : 'Off'}</span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">{flag.description}</p>
        </div>
        <div role="radiogroup" aria-label={`${flag.label} setting`} className="inline-flex shrink-0 rounded-lg border border-border p-0.5 bg-muted/40 self-start">
          {['on', 'some', 'off'].map(m => (
            <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={`h-9 px-3 rounded-md text-xs font-medium transition-colors ${mode === m ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {m === 'on' ? 'On' : m === 'off' ? 'Off' : 'Some gyms'}
            </button>
          ))}
        </div>
      </div>
      {mode === 'some' && (
        <label className="block mt-4">
          <span className="text-xs font-medium">Gym codes (comma separated)</span>
          <input className={`${inputClass} mt-1 font-mono`} value={gyms} onChange={e => setGyms(e.target.value)} placeholder="GYM-ABC123, GYM-XYZ789" autoCapitalize="characters" data-testid={`flag-gyms-${flag.key}`} />
        </label>
      )}
      {dirty && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" className="h-9" onClick={() => { setMode(flag.mode); setGyms(flag.gyms.join(', ')) }} disabled={pending}>Cancel</Button>
          <Button className="h-9" onClick={save} disabled={pending} data-testid={`flag-save-${flag.key}`}>{pending ? 'Saving…' : 'Save'}</Button>
        </div>
      )}
    </Card></div>
  )
}
