import LandingClient from './landing-client'
import { getLandingStats, getPublicGyms } from '@/actions/db/public'
import { getPlatformPricing } from '@/lib/server/pricing'
import { getAppUrl } from '@/lib/url-builder'

export const metadata = { alternates: { canonical: '/' } }

// Tells search engines what BGM is (schema.org). Only real facts: the price is
// the live platform fee from Super Admin settings.
function structuredData(pricing) {
  const url = getAppUrl()
  const description = 'Gym management software for memberships, QR attendance, trainers, payments, live gym traffic and member progress, built for gyms in India.'
  return [
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'BGM — Best Gym Manager', alternateName: 'BGM', url, logo: `${url}/icon.png` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'BGM — Best Gym Manager', url, inLanguage: 'en-IN' },
    {
      '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'BGM — Best Gym Manager', url, description,
      applicationCategory: 'BusinessApplication', operatingSystem: 'Web',
      ...(Number(pricing.BASE_PLATFORM_FEE) > 0 ? { offers: { '@type': 'Offer', price: String(Number(pricing.BASE_PLATFORM_FEE)), priceCurrency: 'INR' } } : {}),
    },
  ]
}

export default async function Page() {
  const [stats, publicGyms, pricing] = await Promise.all([getLandingStats(), getPublicGyms(), getPlatformPricing()])
  const ld = JSON.stringify(structuredData(pricing)).replace(/</g, '\\u003c')
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <LandingClient stats={stats} publicGyms={publicGyms} pricing={{ base: pricing.BASE_PLATFORM_FEE, perMember: pricing.ACTIVE_MEMBER_RATE, registration: pricing.REGISTRATION_FEE }} />
    </>
  )
}
