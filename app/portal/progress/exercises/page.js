import LibraryClient from './library-client'
import { getExerciseLibrary } from '@/actions/db/progress'

export const metadata = { title: 'Exercises & tips' }

export default async function ExercisesPage() {
  return <LibraryClient data={await getExerciseLibrary()} />
}
