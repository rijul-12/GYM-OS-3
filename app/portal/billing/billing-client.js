'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import Link from 'next/link'
import QRCode from 'react-qr-code'
import { Copy, ExternalLink, Landmark, Link2, QrCode, ReceiptText, Smartphone } from 'lucide-react'
import { PortalShell } from '@/components/portal-shell'
import { MemberMissing } from '@/components/member-missing'
import { useBrand } from '@/components/brand-provider'
import { Button } from '@/components/ui/button'
import { Card, Field, inputClass, StatusBadge, formatDate, formatMoney } from '@/components/ui-kit'
import { loadRazorpay } from '@/lib/razorpay-client'
import { createMemberPaymentOrder, verifyMemberPaymentSignature, submitManualPayment } from '@/actions/payments'
import { upiUri } from '@/lib/domain/payment-methods'

// Member → gym payment. Separate from the gym's own BGM subscription.
const ICONS = { UPI: Smartphone, 'QR code': QrCode, 'Bank Transfer': Landmark, 'Payment link': Link2 }
const LABELS = { UPI: 'UPI', 'QR code': 'QR code', 'Bank Transfer': 'Bank', 'Payment link': 'Link' }
export default function BillingClient({ ctx, receipts = true }) {
  const { brand } = useBrand()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [utr, setUtr] = useState('')
  const [method, setMethod] = useState(null)
  if (!ctx || ctx.error) return <MemberMissing title="Payments & Dues" />
  const symbol = String(brand.currency || '₹').split(' ')[0]
  const due = ctx.outstanding
  const m = ctx.methods || { online: ctx.razorpay?.enabled, upi: ctx.upi?.enabled ? { upiId: ctx.upi.upiId } : null }
  const manual = [m.upi && 'UPI', m.qr && 'QR code', m.bank && 'Bank Transfer', m.link && 'Payment link'].filter(Boolean)
  const noOptions = !m.online && manual.length === 0
  const chosen = method && manual.includes(method) ? method : manual[0]

  const payOnline = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (!(await loadRazorpay())) { toast.error('The payment window could not be loaded. Check your connection.'); return }
      const order = await createMemberPaymentOrder()
      if (order.error) { toast.error(order.error); return }
      await new Promise((resolve) => {
        const rzp = new window.Razorpay({
          key: order.keyId, amount: order.amountInPaise, currency: order.currency, order_id: order.orderId,
          name: brand.gymName, description: 'Membership dues',
          prefill: { name: ctx.name, email: ctx.email || undefined, contact: ctx.phone || undefined },
          theme: { color: brand.primaryColor }, modal: { ondismiss: resolve },
          handler: async (r) => {
            const tid = toast.loading('Confirming your payment…')
            try {
              const res = await verifyMemberPaymentSignature(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)
              if (res.success) { toast.success('Payment confirmed. Thank you!', { id: tid }); router.refresh() }
              else if (res.pending) { toast.message('Payment received and being confirmed. Your balance will update shortly.', { id: tid }); router.refresh() }
              else toast.error(res.error || 'The payment could not be confirmed.', { id: tid })
            } catch { toast.error('We could not confirm the payment yet. If money was deducted your balance will update automatically.', { id: tid }) }
            resolve()
          },
        })
        rzp.on('payment.failed', (r) => toast.error(`Payment failed: ${r?.error?.description || 'please try again'}`))
        rzp.open()
      })
    } finally { setBusy(false) }
  }

  const report = async () => {
    if (busy || !chosen) return
    setBusy(true)
    try {
      const res = await submitManualPayment(chosen, utr)
      if (res.error) toast.error(res.error)
      else { toast.success('Sent to your gym for verification.'); setUtr(''); router.refresh() }
    } catch { toast.error('Network error. Nothing was submitted — please try again.') } finally { setBusy(false) }
  }
  const copy = (text, what) => navigator.clipboard?.writeText(text).then(() => toast.success(`${what} copied`))

  return (
    <PortalShell title="Payments & Dues">
      <div className="space-y-4 max-w-2xl mx-auto">
        <Card>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Outstanding balance</div>
          <div className="font-display text-4xl font-bold mt-1" data-testid="member-due">{formatMoney(due, symbol)}</div>
          {due === 0 && <div className="text-sm text-success mt-1">You are all paid up.</div>}
          {ctx.pendingVerification && <div className="mt-3 rounded-lg border border-warning/30 bg-warning/10 text-warning text-sm px-3 py-2" data-testid="upi-pending">A payment you reported is waiting for your gym to verify it. Your balance updates once they confirm.</div>}
        </Card>

        {due > 0 && (
          noOptions ? (
            <Card title="How to pay"><p className="text-sm text-foreground/60">Your gym collects payments at the front desk. Once they record your payment, your balance updates here.</p></Card>
          ) : (<>
            {m.online && (
              <Card title="Pay online" subtitle="Card, UPI or net-banking. Confirmed automatically.">
                <Button disabled={busy} onClick={payOnline} className="w-full h-12 text-white border-0" style={{ background: brand.primaryColor }}>{busy ? 'Please wait…' : `Pay ${formatMoney(due, symbol)}`}</Button>
              </Card>
            )}
            {manual.length > 0 && (
              <Card title="Pay your gym directly" subtitle="Pay from any app, then tell your gym. They confirm when the money arrives.">
                {manual.length > 1 && (
                  <div className="grid grid-cols-2 sm:flex gap-2 mb-4" role="tablist" aria-label="How you pay">
                    {manual.map(k => { const Icon = ICONS[k]; return (
                      <button key={k} role="tab" aria-selected={chosen === k} onClick={() => setMethod(k)} data-testid={`method-${k.replace(' ', '-').toLowerCase()}`}
                        className={`min-h-11 px-3 rounded-lg border text-sm inline-flex items-center justify-center gap-1.5 transition-colors ${chosen === k ? 'border-foreground bg-foreground text-background' : 'border-border hover:bg-accent'}`}><Icon className="h-4 w-4" aria-hidden />{LABELS[k]}</button>
                    ) })}
                  </div>
                )}

                {chosen === 'UPI' && (<div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                    <div className="bg-white p-3 rounded-xl shrink-0" data-testid="upi-qr"><QRCode value={upiUri({ upiId: m.upi.upiId, name: brand.gymName, amount: due, note: 'Membership' })} size={168} /></div>
                    <div className="text-sm text-foreground/70 space-y-2 w-full min-w-0">
                      <p>Scan with any UPI app. <strong className="text-foreground">{formatMoney(due, symbol)}</strong> is already filled in.</p>
                      <div className="flex gap-2">
                        <input readOnly value={m.upi.upiId} className={`${inputClass} font-mono`} aria-label="Gym UPI ID" data-testid="gym-upi-id" />
                        <Button variant="outline" className="h-11 shrink-0" aria-label="Copy UPI ID" onClick={() => copy(m.upi.upiId, 'UPI ID')}><Copy className="h-4 w-4" /></Button>
                      </div>
                      <a className="sm:hidden inline-flex items-center justify-center gap-1.5 w-full h-11 rounded-lg text-white text-sm font-medium" style={{ background: brand.primaryColor }} href={upiUri({ upiId: m.upi.upiId, name: brand.gymName, amount: due, note: 'Membership' })}>Open my UPI app</a>
                    </div>
                  </div>
                </div>)}

                {chosen === 'QR code' && (<div className="flex flex-col items-center gap-2 text-sm text-foreground/70">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.qr.url} alt={`${brand.gymName} payment QR`} className="w-56 max-w-full aspect-square object-contain rounded-xl bg-white p-2 border border-border" data-testid="gym-qr-image" />
                  <p>Scan and pay <strong className="text-foreground">{formatMoney(due, symbol)}</strong>. Type the amount yourself if your app asks.</p>
                </div>)}

                {chosen === 'Bank Transfer' && (<dl className="text-sm divide-y divide-border rounded-lg border border-border" data-testid="gym-bank">
                  {[['Amount', formatMoney(due, symbol)], ['Account name', m.bank.accountName], ['Account number', m.bank.accountNumber, true], ['IFSC', m.bank.ifsc, true], ['Bank', m.bank.bankName]].filter(r => r[1]).map(([k, v, c]) => (
                    <div key={k} className="flex items-center justify-between gap-3 px-3 py-2.5"><dt className="text-foreground/60">{k}</dt><dd className="flex items-center gap-2 font-medium text-right break-all">{v}{c && <button className="p-1 -m-1 rounded hover:bg-accent" aria-label={`Copy ${k}`} onClick={() => copy(v, k)}><Copy className="h-3.5 w-3.5" /></button>}</dd></div>
                  ))}
                </dl>)}

                {chosen === 'Payment link' && (<div className="space-y-2 text-sm text-foreground/70">
                  <a href={m.link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 w-full h-11 rounded-lg border border-border font-medium text-foreground hover:bg-accent" data-testid="gym-paylink">Open your gym's payment page<ExternalLink className="h-4 w-4" /></a>
                  <p>Pay <strong className="text-foreground">{formatMoney(due, symbol)}</strong> there, then come back to tell your gym.</p>
                </div>)}

                {m.note && <p className="mt-3 text-sm rounded-lg bg-muted px-3 py-2">{m.note}</p>}

                <div className="mt-4"><Field label="Transaction reference / UTR (recommended)" hint="Helps your gym find your payment."><input className={inputClass} value={utr} maxLength={30} autoComplete="off" onChange={e => setUtr(e.target.value)} disabled={ctx.pendingVerification} data-testid="utr" /></Field></div>
                <Button variant="outline" disabled={busy || ctx.pendingVerification} onClick={report} className="w-full min-h-11 h-auto py-2.5 mt-3 whitespace-normal text-center" data-testid="report-upi">{ctx.pendingVerification ? 'Waiting for your gym to verify' : busy ? 'Submitting…' : `I have paid ${formatMoney(due, symbol)} — notify my gym`}</Button>
                <p className="text-[11px] text-muted-foreground mt-2">Telling your gym does not mark it as paid. Only your gym can confirm it.</p>
              </Card>
            )}
          </>)
        )}

        <Card title="Payment history">
          {ctx.history.length === 0 ? <div className="text-sm text-muted-foreground">No payments recorded yet.</div> : (
            <ul className="divide-y divide-border -my-2">
              {ctx.history.map(h => (
                <li key={h.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div><div>{formatDate(h.resolved_at || h.created_at)}</div><div className="text-[11px] text-muted-foreground">{h.method}</div></div>
                  <div className="flex items-center gap-3">
                    <div className="text-right"><div className="font-medium tabular-nums">{formatMoney(h.amount, symbol)}</div><StatusBadge status={h.status} /></div>
                    {receipts && h.status === 'PAID' && <Link href={`/receipt/${h.id}`} className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-border text-xs font-medium hover:bg-accent transition-colors" aria-label={`Receipt for ${formatMoney(h.amount, symbol)} on ${formatDate(h.resolved_at || h.created_at)}`} data-testid="receipt-link"><ReceiptText className="h-3.5 w-3.5" />Receipt</Link>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </PortalShell>
  )
}
