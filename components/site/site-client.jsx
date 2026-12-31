'use client'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Menu, X, CheckCircle2, Loader2 } from 'lucide-react'
import { submitEnquiry } from '@/actions/website-public'

// Interactive pieces of a public gym website: the application form (inline or
// in a dialog) and the phone menu. In preview mode nothing is sent.

const Ctx = createContext({ open: () => { }, preview: false })
export const useEnquiry = () => useContext(Ctx)

export function EnquiryProvider({ slug, plans, info, preview = false, page = '', children }) {
  const [state, setState] = useState(null) // { type, planId }
  const open = useCallback((type = 'join', planId = '') => setState({ type, planId }), [])
  return (
    <Ctx.Provider value={{ open, preview }}>
      {children}
      {state && <EnquiryDialog onClose={() => setState(null)}><EnquiryForm slug={slug} plans={plans} info={info} preview={preview} page={page} initialType={state.type} initialPlan={state.planId} onDone={() => { }} /></EnquiryDialog>}
    </Ctx.Provider>
  )
}

export function EnquiryButton({ type = 'join', planId = '', className = '', children, testId }) {
  const { open } = useEnquiry()
  return <button type="button" className={className} onClick={() => open(type, planId)} data-testid={testId}>{children}</button>
}

function EnquiryDialog({ onClose, children }) {
  const [mounted, setMounted] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    setMounted(true)
    const prev = document.activeElement
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const t = setTimeout(() => ref.current?.querySelector('input,select,textarea,button')?.focus(), 30)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(t); document.body.style.overflow = overflow; prev?.focus?.() }
  }, [onClose])
  if (!mounted) return null
  return createPortal(
    <div className="site-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Send your details" className="site-dialog" data-testid="site-dialog">
        <button type="button" onClick={onClose} className="site-dialog-close" aria-label="Close"><X size={18} /></button>
        {children}
      </div>
    </div>, document.querySelector('[data-site-root]') || document.body)
}

const TYPE_LABEL = { join: 'Apply for membership', visit: 'Book a visit', contact: 'Send a message' }

export function EnquiryForm({ slug, plans = [], info = {}, preview = false, page = '', initialType = 'join', initialPlan = '', heading, text }) {
  const uid = useId()
  const [type, setType] = useState(initialType)
  const [form, setForm] = useState({ name: '', phone: '', email: '', dob: '', planId: initialPlan || '', startDate: '', message: '', consent: false, website: '' })
  const [startedAt] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const today = new Date().toISOString().slice(0, 10)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setError(null)
    if (preview) { setError({ message: 'This is a preview. Forms work on your published website.' }); return }
    setBusy(true)
    try {
      const res = await submitEnquiry(slug, { ...form, type, startedAt, page })
      if (res?.success) setDone({ id: res.applicationId })
      else setError({ message: res?.error || 'Something went wrong. Please try again.', field: res?.field })
    } catch {
      setError({ message: 'Could not connect. Check your internet and try again.' })
    } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="site-form-done" role="status" data-testid="enquiry-done">
        <CheckCircle2 size={40} aria-hidden="true" />
        <h3 className="site-h3">Thank you, we have your details</h3>
        <p>{info.name || 'The gym'} will contact you soon{form.phone ? ' on the number you gave' : ''}.</p>
        {done.id && <p className="site-form-ref">Your reference: <strong data-testid="enquiry-ref">{done.id}</strong></p>}
      </div>
    )
  }

  const f = (k) => `${uid}-${k}`
  const err = (k) => error?.field === k
  return (
    <form onSubmit={submit} className="site-form" noValidate data-testid="enquiry-form">
      <h3 className="site-h3">{heading || TYPE_LABEL[type]}</h3>
      {text && <p className="site-muted">{text}</p>}
      <div className="site-seg" role="radiogroup" aria-label="What would you like to do?">
        {Object.entries(TYPE_LABEL).map(([k, v]) => (
          <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)} className={type === k ? 'on' : ''} data-testid={`enquiry-type-${k}`}>{k === 'join' ? 'Join' : k === 'visit' ? 'Visit' : 'Message'}</button>
        ))}
      </div>
      <div className="site-field"><label htmlFor={f('name')}>Full name</label><input id={f('name')} value={form.name} onChange={set('name')} autoComplete="name" required maxLength={80} aria-invalid={err('name')} data-testid="enquiry-name" /></div>
      <div className="site-row">
        <div className="site-field"><label htmlFor={f('phone')}>Phone</label><input id={f('phone')} value={form.phone} onChange={set('phone')} type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} aria-invalid={err('phone')} data-testid="enquiry-phone" /></div>
        <div className="site-field"><label htmlFor={f('email')}>E-mail{type === 'join' ? '' : ' (optional)'}</label><input id={f('email')} value={form.email} onChange={set('email')} type="email" autoComplete="email" maxLength={120} aria-invalid={err('email')} data-testid="enquiry-email" /></div>
      </div>
      {type === 'join' && (
        <>
          {plans.length > 0 && (
            <div className="site-field"><label htmlFor={f('plan')}>Membership plan</label>
              <select id={f('plan')} value={form.planId} onChange={set('planId')} aria-invalid={err('planId')} data-testid="enquiry-plan">
                <option value="">Not sure yet</option>
                {plans.map(p => <option key={p.id} value={p.id}>{p.name} · ₹{Number(p.price).toLocaleString('en-IN')} / {String(p.cycle).toLowerCase()}</option>)}
              </select></div>
          )}
          <div className="site-row">
            <div className="site-field"><label htmlFor={f('start')}>Preferred start date (optional)</label><input id={f('start')} type="date" min={today} value={form.startDate} onChange={set('startDate')} aria-invalid={err('startDate')} /></div>
            <div className="site-field"><label htmlFor={f('dob')}>Date of birth{info.requireDob ? '' : ' (optional)'}</label><input id={f('dob')} type="date" max={today} value={form.dob} onChange={set('dob')} aria-invalid={err('dob')} /></div>
          </div>
        </>
      )}
      <div className="site-field"><label htmlFor={f('msg')}>{type === 'contact' ? 'Message' : type === 'visit' ? 'When would you like to visit? (optional)' : 'Anything else? (optional)'}</label><textarea id={f('msg')} rows={3} value={form.message} onChange={set('message')} maxLength={1000} aria-invalid={err('message')} data-testid="enquiry-message" /></div>
      {/* Hidden from people; bots fill it in. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
        <label htmlFor={f('website')}>Website</label><input id={f('website')} tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
      </div>
      <label className="site-check"><input type="checkbox" checked={form.consent} onChange={set('consent')} aria-invalid={err('consent')} data-testid="enquiry-consent" /><span>{info.privacyNote || `I agree that ${info.name || 'the gym'} may store these details and contact me about my enquiry.`}</span></label>
      {error && <p className="site-error" role="alert" data-testid="enquiry-error">{error.message}</p>}
      <button type="submit" disabled={busy} className="site-btn site-btn-primary site-btn-block" data-testid="enquiry-submit">
        {busy ? <><Loader2 size={18} className="site-spin" aria-hidden="true" /> Sending…</> : 'Send my details'}
      </button>
      {preview && <p className="site-muted site-small">Preview: the form is switched off here.</p>}
    </form>
  )
}

export function MobileNav({ links, cta }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <div className="site-mobile-nav">
      <button type="button" className="site-icon-btn" aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(o => !o)} data-testid="site-menu">{open ? <X size={22} /> : <Menu size={22} />}</button>
      {open && (
        <div className="site-mobile-panel">
          <nav aria-label="Site">{links.map(l => <a key={l.href} href={l.href} aria-current={l.current ? 'page' : undefined} onClick={() => setOpen(false)}>{l.label}</a>)}</nav>
          {cta}
        </div>
      )}
    </div>
  )
}
