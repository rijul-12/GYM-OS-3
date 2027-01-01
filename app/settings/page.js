import { Suspense } from 'react'
import { getPrivacy, hides } from '@/lib/server/privacy'
import SettingsClient from './settings-client'
import { requireRole } from '@/lib/server/session'
import { computeMonthlyCost } from '@/lib/server/pricing'
import { getAppUrl } from '@/lib/url-builder'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const session = await requireRole('owner')
  const cost = hides(await getPrivacy(session), 'finance') ? null : await computeMonthlyCost(session.gymId)
  return <Suspense><SettingsClient cost={cost} appUrl={getAppUrl()} /></Suspense>
}
