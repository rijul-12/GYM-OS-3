import { SuperAdminShell } from '@/components/superadmin-shell'
import { getAdminExerciseLibrary } from '@/actions/db/progress'
import ExercisesAdminClient from './exercises-client'

export const metadata = { title: 'Exercise library' }
export const dynamic = 'force-dynamic'

export default async function ExercisesAdminPage() {
  const data = await getAdminExerciseLibrary()
  return (
    <SuperAdminShell title="Exercise library" subtitle="The exercises every member sees in BGM Progress. Members' own workouts and custom exercises are private and not shown here.">
      <ExercisesAdminClient data={data} />
    </SuperAdminShell>
  )
}
