'use client'
// Small presentational helpers shared by the portal pages.
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, animate } from 'framer-motion'
import { Inbox, X } from 'lucide-react'
import { EASE_OUT, transition } from '@/lib/motion'

export function Card({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-border bg-card text-card-foreground transition-colors duration-200 hover:border-ring/40 p-4 sm:p-5 min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="text-[13px] text-muted-foreground mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

// Callers pass a hex "tone"; map the ones the app uses onto theme colours so
// they stay readable in light mode. Unknown colours are used as given.
const TONE_CLASS = {
  '#f59e0b': 'text-warning', '#fbbf24': 'text-warning',
  '#ef4444': 'text-destructive', '#f87171': 'text-destructive',
  '#10b981': 'text-success', '#22c55e': 'text-success', '#34d399': 'text-success',
}

/**
 * Shows the real value on first paint (so screen readers, tests and slow
 * devices never see a fake number), then counts smoothly when a live refresh
 * changes it.
 */
function LiveNumber({ value }) {
  const [shown, setShown] = useState(value)
  const prev = useRef(value)
  useEffect(() => {
    const from = prev.current
    prev.current = value
    if (typeof value !== 'number' || typeof from !== 'number' || from === value) { setShown(value); return }
    const controls = animate(from, value, {
      duration: 0.5, ease: EASE_OUT,
      onUpdate: (v) => setShown(Number.isInteger(value) ? Math.round(v) : Math.round(v * 100) / 100),
    })
    return () => controls.stop()
  }, [value])
  return <>{shown}</>
}

// Soft colour accents for stat cards: an icon tile and a faint corner wash.
const ACCENTS = {
  red: { tile: 'bg-rose-500/10 text-rose-500 dark:text-rose-400', wash: 'from-rose-500/[0.07]' },
  green: { tile: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', wash: 'from-emerald-500/[0.07]' },
  blue: { tile: 'bg-sky-500/10 text-sky-600 dark:text-sky-400', wash: 'from-sky-500/[0.07]' },
  amber: { tile: 'bg-amber-500/15 text-amber-600 dark:text-amber-400', wash: 'from-amber-500/[0.08]' },
  violet: { tile: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', wash: 'from-violet-500/[0.07]' },
  orange: { tile: 'bg-orange-500/10 text-orange-600 dark:text-orange-400', wash: 'from-orange-500/[0.07]' },
}

export function Stat({ label, value, hint, tone, icon: Icon, accent }) {
  const toneClass = tone ? TONE_CLASS[String(tone).toLowerCase()] : ''
  const a = ACCENTS[accent] || null
  return (
    <div className={`lift relative overflow-hidden rounded-xl border border-border bg-card p-4 min-w-0 ${a ? `bg-gradient-to-br ${a.wash} to-transparent` : ''}`} data-testid="stat">
      {Icon && <span className={`mb-3 h-8 w-8 rounded-lg flex items-center justify-center ${a ? a.tile : 'bg-muted text-muted-foreground'}`} aria-hidden="true"><Icon className="h-4 w-4" /></span>}
      <div className="text-[13px] text-muted-foreground truncate">{label}</div>
      <div
        className={`font-display text-2xl sm:text-[28px] leading-tight font-semibold mt-1 tabular-nums truncate ${toneClass}`}
        style={tone && !toneClass ? { color: tone } : undefined}
      >
        <LiveNumber value={value} />
      </div>
      {hint && <div className="text-xs text-muted-foreground mt-1 truncate">{hint}</div>}
    </div>
  )
}

export function Empty({ title, hint, children }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
      <div className="mx-auto mb-3 h-9 w-9 rounded-full bg-muted flex items-center justify-center" aria-hidden="true">
        <Inbox className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="text-sm font-medium">{title}</div>
      {hint && <div className="text-[13px] text-muted-foreground mt-1 max-w-md mx-auto">{hint}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

const OK = 'bg-success/10 text-success ring-success/20'
const WARN = 'bg-warning/10 text-warning ring-warning/20'
const BAD = 'bg-destructive/10 text-destructive ring-destructive/20'
const STATUS_TONE = {
  Active: OK, Paid: OK, PAID: OK, COMPLETED: OK,
  Pending: WARN, Partial: WARN, Invited: WARN, PENDING_VERIFICATION: WARN, COMPLETED_WITH_ERRORS: WARN, Trial: WARN,
  Expired: BAD, Unpaid: BAD, Suspended: BAD, REJECTED: BAD, FAILED: BAD, REFUNDED: BAD,
}
const STATUS_LABEL = { PENDING_VERIFICATION: 'Pending verification', PAID: 'Paid', REJECTED: 'Rejected', REFUNDED: 'Refunded', FAILED: 'Failed', COMPLETED: 'Completed', COMPLETED_WITH_ERRORS: 'Completed with errors', Pending_Payment: 'Payment pending' }

export function StatusBadge({ status }) {
  if (!status) return null
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium px-2 py-0.5 rounded-md ring-1 ring-inset whitespace-nowrap ${STATUS_TONE[status] || 'bg-muted text-muted-foreground ring-border'}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
      {STATUS_LABEL[status] || status}
    </span>
  )
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Dialog that works on every screen: a bottom sheet on phones, a centred
 * panel on larger screens. Esc and the backdrop close it, focus stays inside
 * while it is open and returns to where it was afterwards.
 */
export function Modal({ open, onClose, title, children, footer, wide = false }) {
  const panel = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const before = document.activeElement
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = setTimeout(() => {
      const el = panel.current
      if (el && !el.contains(document.activeElement)) (el.querySelector('[autofocus]') || el.querySelector(FOCUSABLE) || el).focus({ preventScroll: true })
    }, 30)
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onCloseRef.current?.(); return }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null)
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      if (before && typeof before.focus === 'function') before.focus({ preventScroll: true })
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1, transition: transition.base }} exit={{ opacity: 0, transition: transition.exit }}
          />
          <motion.div
            ref={panel}
            tabIndex={-1}
            className={`relative w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[92dvh] flex flex-col bg-popover text-popover-foreground border border-border rounded-t-2xl sm:rounded-xl shadow-2xl shadow-black/30 outline-none`}
            initial={{ opacity: 0, y: 16, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: transition.slow }}
            exit={{ opacity: 0, y: 8, transition: transition.exit }}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border shrink-0">
              <h2 className="text-[15px] font-semibold tracking-tight truncate">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="h-9 w-9 -mr-2 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
            {footer && <div className="shrink-0 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Field({ label, hint, error, children }) {
  return (
    <label className="block min-w-0">
      <span className="text-[13px] font-medium text-foreground/80">{label}</span>
      <div className="mt-1.5">{children}</div>
      {error ? <span className="text-xs text-destructive mt-1.5 block" role="alert">{error}</span> : hint ? <span className="text-xs text-muted-foreground mt-1.5 block">{hint}</span> : null}
    </label>
  )
}

export const inputClass = 'w-full h-11 rounded-lg bg-background border border-input px-3 text-base sm:text-sm outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground/70 hover:border-ring/60 focus:border-ring focus:ring-[3px] focus:ring-ring/20 disabled:opacity-60'

// Dates and times are formatted in an explicit timezone, never the runtime's own:
// the server (UTC on Vercel) and the browser must produce identical text, or React
// reports a hydration mismatch and the server HTML shows the wrong time.
export const DEFAULT_TIMEZONE = 'Asia/Kolkata'
export const formatDate = (d, timeZone = DEFAULT_TIMEZONE) => {
  if (!d) return '—'
  const dt = new Date(String(d).length === 10 ? `${d}T12:00:00Z` : d)
  return isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: String(d).length === 10 ? 'UTC' : timeZone })
}
export const formatTime = (d, timeZone = DEFAULT_TIMEZONE) => {
  const dt = new Date(d)
  return isNaN(dt.getTime()) ? '—' : dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone })
}
// '••••••' is what the server sends in place of an amount hidden by Privacy Mode.
export const formatMoney = (n, symbol = '₹') => n === '••••••' ? `${symbol}••••••` : `${symbol}${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
