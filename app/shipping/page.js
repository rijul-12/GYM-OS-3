import { LegalPage } from '@/components/legal-page'

export const metadata = { title: 'Shipping & Delivery Policy — BGM', alternates: { canonical: '/shipping' } }
export const revalidate = 300

export default function ShippingPolicy() {
  return (
    <LegalPage title="Shipping & Delivery Policy" updated="January 2027">
      <section><h2>No physical shipping</h2><p>BGM is an online software service. We do not sell or ship any physical goods, so no shipping charges apply.</p></section>
      <section><h2>BGM subscriptions (gym owners)</h2><p>Your subscription is delivered online. It is activated on your account as soon as your payment is confirmed, normally within a few seconds and at most within 24 hours. You can see the status and your receipt on the Subscription page. If your plan is not active within 24 hours of a successful payment, contact us and we will activate it or refund you.</p></section>
      <section><h2>Gym memberships (members)</h2><p>Gym membership services are provided in person by your gym, at the gym. BGM only records the membership and the payment; your gym is responsible for providing the service.</p></section>
    </LegalPage>
  )
}
