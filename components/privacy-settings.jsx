'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card, Field, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { PRIVACY_CATEGORIES, PRIVACY_MINUTES } from '@/lib/domain/privacy'
import { getPrivacyState, savePrivacyPrefs, setPrivacyPin } from '@/actions/db/privacy'

const MODES = [['presentation', 'Presentation Mode'], ['strict', 'Strict Privacy Mode']]

export function PrivacySettings() {
  const [s, setS] = useState(null)
  const [prefs, setPrefs] = useState(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { getPrivacyState().then(r => { if (!r?.error) { setS(r); setPrefs(r.prefs) } }) }, [])
  if (!s || !prefs) return <Card><div className="text-sm text-muted-foreground">Loading…</div></Card>
  if (s.active) return <Card title="Privacy Mode"><p className="text-sm text-muted-foreground">Exit Privacy Mode to change these settings.</p></Card>

  const toggle = (mode, key) => setPrefs(p => ({ ...p, [mode]: p[mode].includes(key) ? p[mode].filter(k => k !== key) : [...p[mode], key] }))
  const save = async () => {
    setBusy(true)
    const r = await savePrivacyPrefs(prefs)
    setBusy(false)
    if (r?.error) return toast.error(r.error)
    setPrefs(r.prefs); toast.success('Privacy settings saved')
  }
  const savePin = async (value) => {
    setBusy(true)
    const r = await setPrivacyPin(value)
    setBusy(false)
    if (r?.error) return toast.error(r.error)
    setS(r); setPin(''); toast.success(value ? 'Privacy PIN set' : 'Privacy PIN removed')
  }

  return (<>
    <Card title="What each mode hides" subtitle="Switch modes from the eye button at the top of any page. Hidden details never reach the screen — they are removed before the page is sent.">
      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-sm min-w-[460px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-2 px-1 font-medium">Hide</th>{MODES.map(([m, l]) => <th key={m} className="py-2 px-1 font-medium text-center w-32">{l}</th>)}</tr></thead>
          <tbody>
            {PRIVACY_CATEGORIES.map(c => (
              <tr key={c.key} className="border-t border-border">
                <td className="py-3 px-1"><div className="font-medium">{c.label}</div><div className="text-xs text-muted-foreground">{c.hint}</div></td>
                {MODES.map(([m]) => (
                  <td key={m} className="py-3 px-1 text-center">
                    <input type="checkbox" className="h-5 w-5 accent-current" data-testid={`privacy-${m}-${c.key}`} checked={prefs[m].includes(c.key)} onChange={() => toggle(m, c.key)} aria-label={`${c.label} in ${m}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 grid sm:grid-cols-2 gap-4 items-end">
        <Field label="Switch back to Normal automatically after" hint="Also ends when you sign out.">
          <select className={inputClass} data-testid="privacy-minutes" value={prefs.minutes} onChange={e => setPrefs(p => ({ ...p, minutes: Number(e.target.value) }))}>
            {PRIVACY_MINUTES.map(n => <option key={n} value={n}>{n < 60 ? `${n} minutes` : n === 60 ? '1 hour' : `${n / 60} hours`}</option>)}
          </select>
        </Field>
        <div><Button onClick={save} disabled={busy} data-testid="privacy-save" className="h-10">Save</Button></div>
      </div>
    </Card>
    <Card className="mt-4" title="Privacy PIN" subtitle="Optional. When set, leaving Privacy Mode asks for this PIN, so someone holding your phone can't switch it off.">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
        <Field label={s.prefs.pinSet ? 'New PIN' : 'PIN'} hint="4 to 6 digits.">
          <input className={`${inputClass} sm:w-40`} data-testid="privacy-pin-new" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Button onClick={() => savePin(pin)} disabled={busy || pin.length < 4} data-testid="privacy-pin-save" className="h-10">{s.prefs.pinSet ? 'Change PIN' : 'Set PIN'}</Button>
        {s.prefs.pinSet && <Button variant="outline" onClick={() => savePin(null)} disabled={busy} className="h-10" data-testid="privacy-pin-remove">Remove PIN</Button>}
      </div>
      <p className="text-xs text-muted-foreground mt-3">{s.prefs.pinSet ? 'A PIN is set.' : 'No PIN set: Exit works with one tap.'}</p>
    </Card>
  </>)
}
