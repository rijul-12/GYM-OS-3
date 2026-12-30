import { SuperAdminShell } from '@/components/superadmin-shell'
import { getFeatureFlags } from '@/actions/db/ops'
import FlagsClient from './flags-client'

export const metadata = { title: 'Feature flags' }
export const dynamic = 'force-dynamic'

export default async function FlagsPage() {
  const flags = await getFeatureFlags()
  return (
    <SuperAdminShell title="Feature flags" subtitle="Turn features on or off without a new release. Changes reach every gym within about 30 seconds.">
      <FlagsClient initial={flags || []} />
    </SuperAdminShell>
  )
}
