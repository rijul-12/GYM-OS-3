import StudioClient from './studio-client'
import { getStudio } from '@/actions/db/website'
import { requireRole } from '@/lib/server/session'

export const metadata = { title: 'Website Studio' }

export default async function WebsiteStudioPage() {
  await requireRole('owner')
  return <StudioClient data={await getStudio()} />
}
