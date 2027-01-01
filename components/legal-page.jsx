import Link from 'next/link'
import { getBusinessDetails } from '@/lib/server/business'

/** Shared layout for the public policy pages. */
export async function LegalPage({ title, updated, children }) {
  const b = await getBusinessDetails()
  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-5 sm:px-6 py-12 sm:py-20">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">← BGM — Best Gym Manager</Link>
        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight mt-6">{title}</h1>
        {updated && <p className="text-sm text-muted-foreground mt-2">Last updated: {updated}</p>}
        <div className="mt-10 space-y-8 text-foreground/80 leading-relaxed [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">{children}</div>
        <div className="mt-12 text-sm text-muted-foreground space-y-1">
          {b.legalName && <p>BGM is operated by {b.legalName}{b.address ? `, ${b.address}` : ''}.</p>}
          <p>Questions? {b.email ? <a className="underline" href={`mailto:${b.email}`}>{b.email}</a> : null}{b.email ? ' · ' : ''}<Link className="underline" href="/contact">Contact us</Link></p>
          <p className="pt-2 flex flex-wrap gap-x-4 gap-y-1"><Link className="hover:text-foreground" href="/privacy">Privacy</Link><Link className="hover:text-foreground" href="/terms">Terms</Link><Link className="hover:text-foreground" href="/refund">Cancellation &amp; Refunds</Link><Link className="hover:text-foreground" href="/shipping">Shipping &amp; Delivery</Link><Link className="hover:text-foreground" href="/contact">Contact</Link></p>
        </div>
      </div>
    </div>
  )
}
