import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import EnquiriesClient from './enquiries-client'
import { getEnquiries } from '@/actions/db/website-enquiries'
import { getStudio } from '@/actions/db/website'
import { getPlans } from '@/actions/db/plans'
import { getTrainers } from '@/actions/db/trainers'
import { requireRole } from '@/lib/server/session'

export const metadata = { title: 'Website enquiries' }

export default async function EnquiriesPage() {
  await requireRole('owner')
  const studio = await getStudio()
  if (!studio?.error && !studio.exists) redirect('/website-studio')
  const [res, plans, trainers] = await Promise.all([getEnquiries(), getPlans(), getTrainers()])
  return (
    <Suspense>
      <EnquiriesClient enquiries={res.enquiries || []} error={res.error || null} plans={plans || []} trainers={trainers || []} />
    </Suspense>
  )
}
