import RecordsClient from './records-client'
import { getRecordsOverview } from '@/actions/db/progress'

export const metadata = { title: 'Personal bests' }

export default async function RecordsPage() {
  return <RecordsClient data={await getRecordsOverview()} />
}
