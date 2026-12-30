import { SuperAdminShell } from '@/components/superadmin-shell'
import { getErrorGroups } from '@/actions/db/ops'
import ErrorsClient from './errors-client'

export const metadata = { title: 'Errors' }
export const dynamic = 'force-dynamic'

export default async function ErrorsPage({ searchParams }) {
  const sp = await searchParams
  const status = sp?.status === 'resolved' ? 'resolved' : 'open'
  const data = await getErrorGroups({ status })
  return (
    <SuperAdminShell title="Errors" subtitle="Crashes and failures from browsers and the server, grouped so each bug appears once">
      <ErrorsClient data={data || { groups: [], daily: [], counts: { open: 0, resolved: 0 } }} status={status} />
    </SuperAdminShell>
  )
}
