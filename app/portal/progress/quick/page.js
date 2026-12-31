import QuickClient from './quick-client'
import { getQuickPbs } from '@/actions/db/progress'

export const metadata = { title: 'Quick PB · BGM Progress' }

export default async function QuickPbPage({ searchParams }) {
  const sp = await searchParams
  return <QuickClient data={await getQuickPbs()} initialExercise={typeof sp?.exercise === 'string' ? sp.exercise : null} />
}
