import OverviewClient from './overview-client'
import { getProgressOverview } from '@/actions/db/progress'

export const metadata = { title: 'BGM Progress' }

export default async function ProgressPage() {
  return <OverviewClient data={await getProgressOverview()} />
}
