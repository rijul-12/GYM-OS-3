import { requireRole } from '@/lib/server/session'
import { getPreviewData } from '@/actions/db/website'
import PreviewClient from './preview-client'

export const metadata = { title: 'Website preview', robots: { index: false, follow: false } }

// Private preview of the owner's draft. Never cached, never public.
export default async function PreviewPage({ params }) {
  await requireRole('owner')
  const { path = [] } = await params
  const data = await getPreviewData()
  if (data?.error) return <main className="p-8 text-sm" data-testid="preview-error">{data.error}</main>
  return <PreviewClient initial={data} pageSlug={path.join('/')} />
}
