import ExerciseClient from './exercise-client'
import { getExerciseDetail } from '@/actions/db/progress'

export const metadata = { title: 'Exercise' }

export default async function ExercisePage({ params }) {
  const { id } = await params
  return <ExerciseClient data={await getExerciseDetail(decodeURIComponent(id))} />
}
