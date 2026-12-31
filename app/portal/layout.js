import { requireRole } from '@/lib/server/session'
import { isEnabled } from '@/lib/server/flags'
import { PortalFlagsProvider } from '@/components/portal-flags'

export const metadata = { title: 'Member Portal' }

export default async function PortalLayout({ children }) {
  const session = await requireRole('member')
  const progress = await isEnabled('bgm_progress', session.gymId)
  return <PortalFlagsProvider value={{ progress }}>{children}</PortalFlagsProvider>
}
