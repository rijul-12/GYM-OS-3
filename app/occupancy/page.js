import OccupancyClient from './occupancy-client'
import { DashShell } from '@/components/dash-shell'
import { PrivacyHidden } from '@/components/privacy-hidden'
import { getOccupancyStats } from '@/actions/db/occupancy'

export const metadata = { title: 'Live Traffic' }

export default async function OccupancyPage() {
  const stats = await getOccupancyStats()
  if (stats.privacyHidden) return <DashShell title="Live Traffic"><PrivacyHidden /></DashShell>
  return <OccupancyClient stats={stats} />
}
