'use client'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { Search, Phone, Mail, MessageCircle, UserPlus, Link2, Loader2 } from 'lucide-react'
import { DashShell } from '@/components/dash-shell'
import { Button } from '@/components/ui/button'
import { Card, Modal, Field, inputClass, formatDate, formatTime, Empty } from '@/components/ui-kit'
import { StudioTabs } from '@/components/studio/studio-tabs'
import { STATUS_LABEL, ENQUIRY_TYPES, MANUAL_STATUSES, ENQUIRY_STATUSES } from '@/lib/domain/website/enquiry'
import { getEnquiryDetail, setEnquiryStatus, addEnquiryNote, convertEnquiry, linkEnquiryToMember } from '@/actions/db/website-enquiries'

const METHODS = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque', 'Other']
const TONE = {
  PENDING_REVIEW: 'bg-primary/12 text-primary ring-primary/30', CONTACTED: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 ring-sky-500/30',
  APPROVED: 'bg-success/12 text-success ring-success/30', REJECTED: 'bg-muted text-muted-foreground ring-border',
  PAYMENT_PENDING: 'bg-warning/12 text-warning ring-warning/30', PAID: 'bg-success/12 text-success ring-success/30',
  CONVERTED_TO_MEMBER: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 ring-violet-500/30',
}
const Badge = ({ s }) => <span className={`inline-flex text-[11.5px] font-medium px-2 py-0.5 rounded-md ring-1 ring-inset whitespace-nowrap ${TONE[s] || ''}`} data-testid="enquiry-status">{STATUS_LABEL[s] || s}</span>
const wa = (p) => `https://wa.me/${String(p || '').replace(/\D/g, '')}`

export default function EnquiriesClient({ enquiries, plans, trainers, error }) {
  const router = useRouter()
  const params = useSearchParams()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('new')
  const [openId, setOpenId] = useState(params.get('open'))
  const pending = enquiries.filter(e => e.status === 'PENDING_REVIEW').length

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return enquiries
      .filter(e => status === 'all' || e.status === status)
      .filter(e => !s || [e.name, e.phone, e.email, e.applicationId, e.planName].some(x => String(x || '').toLowerCase().includes(s)))
      .sort((a, b) => sort === 'new' ? String(b.createdAt).localeCompare(a.createdAt) : String(a.createdAt).localeCompare(b.createdAt))
  }, [enquiries, q, status, sort])

  return (
    <DashShell title="Website Studio" subtitle="Applications and messages from your website">
      <StudioTabs pending={pending} />
      {error ? <Card><p className="text-sm text-muted-foreground">{error}</p></Card> : (
        <>
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <div className="relative flex-1"><Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input className={`${inputClass} pl-9`} placeholder="Search name, phone, e-mail or reference" value={q} onChange={e => setQ(e.target.value)} aria-label="Search enquiries" data-testid="enquiry-search" /></div>
            <select className={`${inputClass} sm:w-48`} value={status} onChange={e => setStatus(e.target.value)} aria-label="Filter by status" data-testid="enquiry-filter"><option value="all">All statuses</option>{ENQUIRY_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
            <select className={`${inputClass} sm:w-40`} value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort"><option value="new">Newest first</option><option value="old">Oldest first</option></select>
          </div>
          {enquiries.length === 0 ? <Empty title="No enquiries yet" hint="When visitors use Join, Book a visit or Contact on your published website, their details appear here and you get a notification." /> : list.length === 0 ? <p className="text-sm text-muted-foreground">Nothing matches your search.</p> : (
            <>
              {/* phones: cards */}
              <ul className="md:hidden space-y-2" data-testid="enquiry-cards">
                {list.map(e => (
                  <li key={e.id}><button type="button" onClick={() => setOpenId(e.id)} className="w-full text-left rounded-xl border border-border bg-card p-4 hover:border-ring/50" data-testid="enquiry-row">
                    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="font-medium truncate">{e.name}</div><div className="text-xs text-muted-foreground mt-0.5">{ENQUIRY_TYPES[e.type]}{e.planName ? ` · ${e.planName}` : ''}</div></div><Badge s={e.status} /></div>
                    <div className="text-xs text-muted-foreground mt-2">{e.phone} · {formatDate(e.createdAt)}</div>
                  </button></li>
                ))}
              </ul>
              {/* larger screens: table */}
              <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground border-b border-border"><tr><th className="font-medium px-4 py-3">Name</th><th className="font-medium px-4 py-3">Contact</th><th className="font-medium px-4 py-3">Request</th><th className="font-medium px-4 py-3">Received</th><th className="font-medium px-4 py-3">Status</th></tr></thead>
                  <tbody>
                    {list.map(e => (
                      <tr key={e.id} className="border-b border-border last:border-0 hover:bg-accent/40 cursor-pointer" onClick={() => setOpenId(e.id)} data-testid="enquiry-row">
                        <td className="px-4 py-3"><button type="button" className="font-medium text-left hover:underline" onClick={(ev) => { ev.stopPropagation(); setOpenId(e.id) }}>{e.name}</button><div className="text-xs text-muted-foreground">{e.applicationId}</div></td>
                        <td className="px-4 py-3"><div>{e.phone}</div><div className="text-xs text-muted-foreground truncate max-w-56">{e.email || '—'}</div></td>
                        <td className="px-4 py-3">{ENQUIRY_TYPES[e.type]}{e.planName && <div className="text-xs text-muted-foreground">{e.planName}</div>}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{formatDate(e.createdAt)}<div className="text-xs text-muted-foreground">{formatTime(e.createdAt)}</div></td>
                        <td className="px-4 py-3"><Badge s={e.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      {openId && <Detail id={openId} plans={plans} trainers={trainers} onClose={() => { setOpenId(null); if (params.get('open')) router.replace('/website-studio/enquiries') }} onChanged={() => router.refresh()} />}
    </DashShell>
  )
}

function Detail({ id, plans, trainers, onClose, onChanged }) {
  const [data, setData] = useState(null)
  const [note, setNote] = useState('')
  const [pending, start] = useTransition()
  const [convert, setConvert] = useState(null)
  const load = async () => { const r = await getEnquiryDetail(id); setData(r) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [id])
  const run = (fn, ok, after) => start(async () => {
    try {
      const r = await fn()
      if (!r || r.error) { toast.error(r?.error || 'That did not work.'); return }
      if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok)
      after?.(r); await load(); onChanged()
    } catch { toast.error('Network error. Please try again.') }
  })
  const e = data?.enquiry
  const done = e?.status === 'CONVERTED_TO_MEMBER'
  return (
    <Modal open onClose={onClose} title={e ? e.name : 'Application'} wide>
      {!data ? <div className="py-10 grid place-items-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : data.error ? <p className="text-sm">{data.error}</p> : (
        <div className="space-y-5" data-testid="enquiry-detail">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex items-center gap-2"><Badge s={e.status} /><span className="text-xs text-muted-foreground">{e.applicationId} · {ENQUIRY_TYPES[e.type]} · {formatDate(e.createdAt)} {formatTime(e.createdAt)}</span></div>
            <div className="flex gap-2">
              <Button variant="outline" asChild className="h-9"><a href={`tel:${e.phone}`}><Phone className="h-4 w-4 mr-1.5" />Call</a></Button>
              <Button variant="outline" asChild className="h-9"><a href={wa(e.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 mr-1.5" />WhatsApp</a></Button>
              {e.email && <Button variant="outline" asChild className="h-9"><a href={`mailto:${e.email}`}><Mail className="h-4 w-4 mr-1.5" />E-mail</a></Button>}
            </div>
          </div>
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {[['Phone', e.phone], ['E-mail', e.email], ['Plan chosen', e.planName ? `${e.planName}${e.planPrice != null ? ` (₹${Number(e.planPrice).toLocaleString('en-IN')} when they applied)` : ''}` : 'Not chosen'], ['Preferred start', e.startDate ? formatDate(e.startDate) : '—'], ['Date of birth', e.dob ? formatDate(e.dob) : '—']].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium break-words">{v || '—'}</dd></div>)}
            {e.message && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Message</dt><dd className="whitespace-pre-wrap">{e.message}</dd></div>}
          </dl>

          {done ? (
            <div className="rounded-lg border border-success/30 bg-success/8 p-3 text-sm flex flex-wrap items-center justify-between gap-2" data-testid="converted">
              <span>Now a member{data.member ? ` · ${data.member.plan || ''}${data.member.paymentStatus ? ` · payment: ${data.member.paymentStatus}` : ''}` : ''}.</span>
              {data.member && <Link href="/members" className="text-primary underline">Open member</Link>}
            </div>
          ) : (
            <div className="rounded-lg border border-border p-3 space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Status"><select className={`${inputClass} w-52`} value={e.status} disabled={pending} onChange={ev => run(() => setEnquiryStatus(id, ev.target.value), 'Status updated.')} data-testid="status-select">{MANUAL_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></Field>
                <Button className="h-11" onClick={() => setConvert({ planId: e.planId || '', startDate: e.startDate || '', amountPaid: '', paymentMethod: 'Cash', trainer_id: '' })} data-testid="convert-open"><UserPlus className="h-4 w-4 mr-2" />Add as member</Button>
              </div>
              {data.matches.length > 0 && (
                <div className="rounded-md bg-warning/10 border border-warning/30 p-3 text-sm space-y-2" data-testid="matches">
                  <p className="font-medium">Already a member? This phone or e-mail matches:</p>
                  {data.matches.map(m => <div key={m.id} className="flex flex-wrap items-center justify-between gap-2"><span>{m.name} · {m.phone || m.email} · {m.status}</span><Button variant="outline" className="h-8 text-xs" disabled={pending} onClick={() => run(() => linkEnquiryToMember(id, m.id), 'Linked to the existing member.')} data-testid="link-member"><Link2 className="h-3.5 w-3.5 mr-1.5" />Link to this member</Button></div>)}
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold mb-2">Internal notes <span className="font-normal text-muted-foreground">(only you see these)</span></h3>
            {data.notes.length === 0 ? <p className="text-sm text-muted-foreground mb-2">No notes yet.</p> : <ul className="space-y-2 mb-3" data-testid="notes">{data.notes.map(n => <li key={n.id} className="rounded-lg bg-muted/50 p-2.5 text-sm"><p className="whitespace-pre-wrap">{n.text}</p><p className="text-[11px] text-muted-foreground mt-1">{formatDate(n.createdAt)} {formatTime(n.createdAt)}</p></li>)}</ul>}
            <div className="flex gap-2"><textarea className="flex-1 rounded-lg bg-background border border-input px-3 py-2 text-base sm:text-sm" rows={2} maxLength={1000} value={note} onChange={ev => setNote(ev.target.value)} placeholder="e.g. Called, coming Saturday 10am" aria-label="New note" data-testid="note-input" /><Button className="self-end h-10" disabled={pending || !note.trim()} onClick={() => run(() => addEnquiryNote(id, note), 'Note added.', () => setNote(''))} data-testid="note-add">Add</Button></div>
          </div>
        </div>
      )}
      {convert && (
        <Modal open onClose={() => setConvert(null)} title={`Add ${e?.name} as a member`} footer={<><Button variant="outline" onClick={() => setConvert(null)}>Cancel</Button><Button disabled={pending || !convert.planId} onClick={() => run(() => convertEnquiry(id, { ...convert, amountPaid: Number(convert.amountPaid) || 0 }), (r) => r.inviteSent ? 'Member added. Login invite e-mailed.' : 'Member added.', () => setConvert(null))} data-testid="convert-confirm">{pending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Add member</Button></>}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">This uses the normal Add member steps: the membership, any payment you record now, and a login invite to {e?.email || 'their e-mail'}.</p>
            <Field label="Membership plan">{plans.length ? <select className={inputClass} value={convert.planId} onChange={ev => setConvert(c => ({ ...c, planId: ev.target.value }))} data-testid="convert-plan"><option value="">Choose a plan</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name} · ₹{Number(p.price).toLocaleString('en-IN')} / {p.cycle}</option>)}</select> : <p className="text-sm">Create a membership plan first on <Link href="/plans" className="underline">Membership Plans</Link>.</p>}</Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Start date"><input type="date" className={inputClass} value={convert.startDate} onChange={ev => setConvert(c => ({ ...c, startDate: ev.target.value }))} /></Field>
              <Field label="Trainer (optional)"><select className={inputClass} value={convert.trainer_id} onChange={ev => setConvert(c => ({ ...c, trainer_id: ev.target.value }))}><option value="">No trainer</option>{trainers.filter(t => String(t.status).toLowerCase() === 'active').map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
              <Field label="Amount received now (₹)" hint="Leave 0 if they have not paid yet — it shows as due."><input type="number" min={0} inputMode="decimal" className={inputClass} value={convert.amountPaid} onChange={ev => setConvert(c => ({ ...c, amountPaid: ev.target.value }))} data-testid="convert-paid" /></Field>
              <Field label="Paid by"><select className={inputClass} value={convert.paymentMethod} onChange={ev => setConvert(c => ({ ...c, paymentMethod: ev.target.value }))}>{METHODS.map(m => <option key={m}>{m}</option>)}</select></Field>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  )
}

