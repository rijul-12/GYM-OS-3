'use client'
// Owner Privacy Mode: the header switch and the "Presentation Mode on" bar.
// The server does the hiding; this only switches modes and reloads the page so
// everything already loaded in the browser is fetched again under the new mode.
import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Eye, EyeOff, ShieldCheck, Check } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Modal, Field, inputClass } from '@/components/ui-kit'
import { Button } from '@/components/ui/button'
import { MODE_LABEL } from '@/lib/domain/privacy'
import { getPrivacyState, startPrivacyMode, exitPrivacyMode } from '@/actions/db/privacy'

// A tiny shared store so the header button and the bar agree.
let state = null
const subs = new Set()
const emit = () => subs.forEach(f => f())
const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
let loading = null
function load() {
  if (!loading) loading = getPrivacyState().then(r => { if (!r?.error) { state = r; emit() } }).catch(() => { })
  return loading
}
const usePrivacy = () => useSyncExternalStore(subscribe, () => state, () => null)

function reloadClean() {
  // Drop anything cached in the browser from the previous mode (gym settings cache), then reload.
  try { localStorage.removeItem('gymos_brand') } catch { }
  window.location.reload()
}

const until = (iso) => { try { return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) } catch { return '' } }

export function PrivacyButton() {
  const p = usePrivacy()
  const [busy, setBusy] = useState(false)
  useEffect(() => { load() }, [])
  if (!p) return null
  const start = async (mode) => {
    if (p.mode === mode) return
    if (p.active && mode === 'normal') return // leaving goes through the bar (PIN)
    setBusy(true)
    const r = await startPrivacyMode(mode)
    if (r?.error) { toast.error(r.error); setBusy(false); return }
    reloadClean()
  }
  const Icon = p.active ? EyeOff : Eye
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={busy} data-testid="privacy-button" aria-label={p.active ? `${MODE_LABEL[p.mode]} is on` : 'Privacy Mode'}
          className={`h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg transition ${p.active ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}>
          <Icon className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Showing your screen to someone?</DropdownMenuLabel>
        {[['normal', 'Normal', 'Everything you are allowed to see'], ['presentation', 'Presentation Mode', 'Hides money and business growth'], ['strict', 'Strict Privacy Mode', 'Also hides phone numbers, e-mails and personal details']].map(([m, label, hint]) => (
          <DropdownMenuItem key={m} data-testid={`privacy-mode-${m}`} disabled={busy || (p.active && m === 'normal')} onSelect={() => start(m)} className="items-start gap-2 py-2">
            <span className="w-4 mt-0.5">{p.mode === m && <Check className="h-4 w-4" />}</span>
            <span><span className="block text-sm font-medium">{label}</span><span className="block text-xs text-muted-foreground">{m === 'normal' && p.active ? 'Use Exit on the yellow bar' : hint}</span></span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {p.active
          ? <div className="px-2 py-1.5 text-xs text-muted-foreground">Settings can be changed in Normal mode.</div>
          : <DropdownMenuItem asChild><Link href="/settings?tab=privacy" className="text-sm">Choose what each mode hides…</Link></DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function PrivacyBar() {
  const p = usePrivacy()
  const [asking, setAsking] = useState(false)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { load() }, [])
  // Ends on its own: reload when the chosen time is up (the server stops honouring it at the same moment).
  useEffect(() => {
    if (!p?.active || !p.until) return
    const ms = new Date(p.until).getTime() - Date.now()
    const t = setTimeout(reloadClean, Math.max(1000, Math.min(ms + 1000, 2 ** 31 - 1)))
    return () => clearTimeout(t)
  }, [p?.active, p?.until])
  if (!p?.active) return null

  const exit = async () => {
    if (p.prefs?.pinSet && !asking) { setAsking(true); return }
    setBusy(true); setErr(null)
    const r = await exitPrivacyMode(pin)
    if (r?.error) { setErr(r.error); setBusy(false); return }
    reloadClean()
  }
  return (
    <div data-testid="privacy-bar" role="status" className="bg-amber-400 text-amber-950 px-4 sm:px-8 py-2 flex items-center gap-3 text-sm print:bg-transparent">
      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0"><strong>{MODE_LABEL[p.mode]} on</strong><span className="hidden sm:inline"> · confidential details are hidden</span>{p.until && <span className="hidden md:inline"> · ends at {until(p.until)}</span>}</span>
      <button type="button" onClick={exit} disabled={busy} data-testid="privacy-exit" className="shrink-0 rounded-md bg-amber-950 text-amber-50 px-3 h-8 font-medium hover:bg-amber-900 transition print:hidden">Exit</button>
      <Modal open={asking} onClose={() => { setAsking(false); setPin(''); setErr(null) }} title="Enter your Privacy PIN"
        footer={<Button onClick={exit} disabled={busy || pin.length < 4} data-testid="privacy-pin-submit">{busy ? 'Checking…' : 'Exit Privacy Mode'}</Button>}>
        <Field label="Privacy PIN" hint="The 4–6 digit PIN you set in Settings → Privacy. Forgot it? Sign out and sign in again." error={err}>
          <input className={inputClass} data-testid="privacy-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter' && pin.length >= 4) exit() }} autoFocus />
        </Field>
      </Modal>
    </div>
  )
}
