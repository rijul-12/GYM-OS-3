import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getReceipt } from '@/actions/db/receipts'
import { PrintButton } from './print-button'

export const metadata = { title: 'Payment receipt', robots: { index: false } }

function when(iso, tz) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('en-IN', { timeZone: tz || 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  } catch { return String(iso).slice(0, 10) }
}

export default async function ReceiptPage({ params }) {
  const { txId } = await params
  const r = await getReceipt(txId)
  if (r.error === 'signin') redirect('/login')
  const back = r.viewer === 'member' ? '/portal/billing' : '/dashboard/payments'

  if (!r.success) {
    return (
      <main className="min-h-[100dvh] grid place-items-center p-6 bg-background text-foreground">
        <div className="max-w-sm text-center">
          <h1 className="font-display text-xl font-semibold">{r.error === 'private' ? 'Hidden in Presentation Mode' : r.error === 'unconfirmed' ? 'No receipt yet' : r.error === 'disabled' ? 'Receipts are turned off' : 'Receipt not found'}</h1>
          <p className="text-sm text-muted-foreground mt-2">{r.error === 'private' ? 'Receipts are private to the gym owner. Exit Presentation Mode to see or print this receipt.' : r.error === 'unconfirmed' ? 'Receipts are issued once a payment is confirmed. A UPI transfer gets one after the gym verifies it.' : r.error === 'disabled' ? 'Receipts are not available right now. Your payment is still recorded.' : 'This receipt does not exist, or it belongs to another account.'}</p>
          <Link href="/" className="inline-block mt-5 text-sm underline underline-offset-2">Go back</Link>
        </div>
      </main>
    )
  }

  const money = `${r.currency}${Number(r.amount).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
  return (
    <main className="min-h-[100dvh] bg-muted/40 text-foreground py-6 sm:py-10 px-4 print:bg-white print:p-0">
      <div className="max-w-xl mx-auto mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link href={back} className="text-sm text-muted-foreground hover:text-foreground">← Back to payments</Link>
        <PrintButton />
      </div>

      <article className="receipt max-w-xl mx-auto rounded-2xl border border-border bg-card shadow-sm overflow-hidden print:shadow-none print:border-0 print:rounded-none" data-testid="receipt">
        <div className="h-1.5" style={{ background: r.gym.color }} />
        <div className="p-6 sm:p-8">
          <header className="flex flex-col-reverse sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="h-10 w-10 rounded-xl grid place-items-center text-[11px] font-bold text-white shrink-0" style={{ background: r.gym.color }}>{(r.gym.logoText || r.gym.name).slice(0, 4).toUpperCase()}</span>
                <h1 className="font-display text-lg font-semibold leading-tight break-words">{r.gym.name}</h1>
              </div>
              <div className="mt-2 text-xs text-muted-foreground space-y-0.5">
                {r.gym.address && <div>{r.gym.address}</div>}
                {(r.gym.phone || r.gym.email) && <div>{[r.gym.phone, r.gym.email].filter(Boolean).join(' · ')}</div>}
                {r.gym.gstin && <div>GSTIN: <span className="font-mono">{r.gym.gstin}</span></div>}
              </div>
            </div>
            <div className="sm:text-right shrink-0">
              <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Payment receipt</div>
              <div className="font-mono text-sm mt-1" data-testid="receipt-number">{r.number}</div>
            </div>
          </header>

          <div className="mt-7 rounded-xl bg-muted/60 p-5 text-center print:bg-transparent print:border print:border-border">
            <div className="text-xs text-muted-foreground">Amount received</div>
            <div className="font-display text-4xl font-bold tabular-nums mt-1" data-testid="receipt-amount">{money}</div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success/15 text-success px-2.5 py-0.5 text-xs font-medium">✓ Paid</div>
          </div>

          <dl className="mt-6 divide-y divide-border text-sm">
            {[
              ['Received from', r.member.name],
              ['Date', when(r.paidAt, r.tz)],
              ['Payment method', r.method],
              r.reference ? ['Reference', r.reference] : null,
              r.note ? ['Note', r.note] : null,
            ].filter(Boolean).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-6 py-2.5">
                <dt className="text-muted-foreground shrink-0">{k}</dt>
                <dd className="text-right break-all">{v}</dd>
              </div>
            ))}
          </dl>

          <footer className="mt-7 pt-4 border-t border-dashed border-border text-[11px] text-muted-foreground leading-relaxed">
            This receipt confirms a payment recorded by {r.gym.name}.{!r.gym.gstin && ' It is not a tax invoice.'}
            <div className="mt-1">Generated with BGM — Best Gym Manager</div>
          </footer>
        </div>
      </article>
    </main>
  )
}
