import PaymentsClient from './payments-client'
import { DashShell } from '@/components/dash-shell'
import { PrivacyHidden } from '@/components/privacy-hidden'
import { getPrivacy, hides } from '@/lib/server/privacy'
import { getMemberTransactions } from '@/actions/db/member_payments'
import { requireRole, getGymContext } from '@/lib/server/session'
import { getGatewayView } from '@/lib/server/gym-gateway'
import { visibleMethods } from '@/lib/domain/payment-methods'
import { isEnabled } from '@/lib/server/flags'

export const metadata = { title: 'Payments' }

export default async function PaymentsPage() {
  const session = await requireRole('owner')
  if (hides(await getPrivacy(session), 'finance')) return <DashShell title="Payments" subtitle="Member payments"><PrivacyHidden /></DashShell>
  const [transactions, ctx, receipts, gateway] = await Promise.all([getMemberTransactions(), getGymContext(session.gymId), isEnabled('receipts', session.gymId), getGatewayView(session.gymId)])
  const m = visibleMethods(ctx.settings, { online: gateway.connected && gateway.enabled })
  return <PaymentsClient transactions={transactions} symbol={String(ctx.settings.currency || '₹ INR').split(' ')[0]} options={{ online: m.online, onlineMode: gateway.connected ? gateway.mode : null, manual: [m.upi && 'UPI', m.qr && 'QR code', m.bank && 'Bank transfer', m.link && 'Payment link'].filter(Boolean) }} receipts={receipts} />
}
