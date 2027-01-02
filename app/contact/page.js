import { LegalPage } from '@/components/legal-page'
import { getBusinessDetails } from '@/lib/server/business'

export const metadata = { title: 'Contact Us — BGM', alternates: { canonical: '/contact' } }
export const revalidate = 300

export default async function ContactPage() {
  const b = await getBusinessDetails()
  const row = (label, value, href) => value ? (
    <div className="grid sm:grid-cols-[10rem_1fr] gap-1 py-3 border-b border-border last:border-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-foreground whitespace-pre-line break-words">{href ? <a className="underline" href={href}>{value}</a> : value}</dd>
    </div>
  ) : null
  return (
    <LegalPage title="Contact Us">
      <section>
        <p>BGM (Best Gym Manager) is gym management software. For help with your account, a subscription payment or anything else, contact us using the details below.</p>
      </section>
      <section>
        {b.complete || b.email ? (
          <dl data-testid="contact-details">
            {row('Business name', b.legalName)}
            {row('Address', b.address)}
            {row('Phone', b.phone, b.phone ? `tel:${b.phone.replace(/[^0-9+]/g, '')}` : null)}
            {row('E-mail', b.email, b.email ? `mailto:${b.email}` : null)}
            {row('GSTIN', b.gstin)}
            {row('Support hours', b.hours)}
          </dl>
        ) : <p>Our contact details are being updated. Please check back shortly.</p>}
      </section>
      <section><h2>Members of a gym</h2><p>Questions about your membership, fees or refunds of membership fees are handled by your gym. Please contact your gym directly; its details are in the BGM app under your profile.</p></section>
    </LegalPage>
  )
}
