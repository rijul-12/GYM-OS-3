import HistoryClient from './history-client'
import { listWorkouts } from '@/actions/db/progress'

export const metadata = { title: 'Workout history' }

export default async function HistoryPage() {
  return <HistoryClient data={await listWorkouts()} />
}
