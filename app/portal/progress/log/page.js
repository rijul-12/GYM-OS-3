import LogClient from './log-client'
import { getProgressBootstrap, getWorkout } from '@/actions/db/progress'

export const metadata = { title: 'Log workout' }

export default async function LogPage({ searchParams }) {
  const sp = await searchParams
  const id = typeof sp?.id === 'string' ? sp.id : null
  const [boot, existing] = await Promise.all([getProgressBootstrap(), id ? getWorkout(id) : null])
  return <LogClient key={id || 'new'} boot={boot} existing={existing} startExercise={typeof sp?.exercise === 'string' ? sp.exercise : null} />
}
