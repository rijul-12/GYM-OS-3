import BillingClient from './billing-client'
import { getMemberPaymentContext } from '@/actions/payments'
import { getSession } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'

export const metadata = { title: 'Payments & Dues' }

export default async function BillingPage() {
  const session = await getSession()
  const [ctx, receipts] = await Promise.all([getMemberPaymentContext(), isEnabled('receipts', session?.gymId)])
  return <BillingClient ctx={ctx} receipts={receipts} />
}
