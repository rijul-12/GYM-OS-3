import { redirect } from 'next/navigation'
import EditorClient from './editor-client'
import StudioClient from '../studio-client'
import { getStudio } from '@/actions/db/website'
import { requireRole } from '@/lib/server/session'

export const metadata = { title: 'Website editor' }

export default async function WebsiteEditorPage() {
  await requireRole('owner')
  const data = await getStudio()
  if (data?.error) return <StudioClient data={data} />
  if (!data.exists) redirect('/website-studio')
  return <EditorClient data={data} />
}
