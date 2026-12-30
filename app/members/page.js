import MembersClient from './members-client'
import { getMembers } from '@/actions/db/members'
import { getPlans } from '@/actions/db/plans'
import { getTrainers } from '@/actions/db/trainers'
import { requireRole } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'

export const metadata = { title: 'Members' }

export default async function MembersPage() {
  const session = await requireRole('owner')
  const [members, plans, trainers, whatsapp] = await Promise.all([getMembers(), getPlans(), getTrainers(), isEnabled('whatsapp_reminders', session.gymId)])
  return <MembersClient initialMembers={members} plans={plans} trainers={trainers} whatsapp={whatsapp} />
}
