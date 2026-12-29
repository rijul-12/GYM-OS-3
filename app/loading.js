'use client'
import { usePathname } from 'next/navigation'
import { PageSkeleton, BrandLoader } from '@/components/page-skeleton'

// Pages without the app's sidebar get the small branded loader; app pages get
// a placeholder shaped like the page that is on its way.
const PUBLIC = ['/login', '/register', '/forgot-password', '/reset-password', '/checkin', '/checkout', '/privacy', '/terms', '/help', '/security', '/offline', '/invite', '/onboarding', '/privacy-policy', '/terms-of-service', '/refund', '/session-expired', '/verify-email']

export default function Loading() {
  const pathname = usePathname() || '/'
  const isPublic = pathname === '/' || PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'))
  return isPublic ? <BrandLoader /> : <PageSkeleton variant="app" />
}
