'use client'
import { useEffect, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Settings2 } from 'lucide-react'
import { Modal } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { updateProgressPrefs } from '@/actions/db/progress'

function Segmented({ value, options, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40">
      {options.map(o => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)}
          className={`h-9 min-w-[52px] px-3 rounded-md text-sm font-medium transition-colors ${value === o ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{o}</button>
      ))}
    </div>
  )
}

/** Units and trainer sharing. Changing units never changes saved workouts. */
export function ProgressSettingsButton({ prefs }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const save = (patch) => start(async () => {
    try {
      const res = await updateProgressPrefs(patch)
      if (res?.error) return toast.error(res.error)
      toast.success('Saved'); router.refresh()
    } catch { toast.error('Network error. Nothing was changed.') }
  })
  return (
    <>
      <Button variant="outline" size="sm" className="h-9" onClick={() => setOpen(true)} data-testid="progress-settings"><Settings2 className="h-4 w-4 mr-1.5" />Settings</Button>
      {mounted && createPortal(<Modal open={open} onClose={() => setOpen(false)} title="BGM Progress settings">
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div><div className="text-sm font-medium">Weight</div><div className="text-xs text-muted-foreground">Used when you log and view sets.</div></div>
            <Segmented label="Weight unit" value={prefs.units.weight} options={['kg', 'lb']} onChange={(v) => save({ weight: v })} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div><div className="text-sm font-medium">Distance</div><div className="text-xs text-muted-foreground">For cardio and carries.</div></div>
            <Segmented label="Distance unit" value={prefs.units.distance} options={['km', 'mi']} onChange={(v) => save({ distance: v })} />
          </div>
          <div className="flex items-start justify-between gap-4 pt-4 border-t border-border">
            <div>
              <div className="text-sm font-medium">Share my progress with my trainer</div>
              <div className="text-xs text-muted-foreground mt-0.5">Your assigned trainer can see (not change) your workouts and personal bests. Your gym owner can't see them either way. You can turn this off at any time.</div>
            </div>
            <Switch checked={prefs.shareWithTrainer} disabled={pending} onCheckedChange={(v) => save({ shareWithTrainer: v })} aria-label="Share my progress with my trainer" data-testid="share-trainer" />
          </div>
          <p className="text-xs text-muted-foreground">Your workouts are saved in kg and metres, so switching units never changes your records.</p>
        </div>
      </Modal>, document.body)}
    </>
  )
}
