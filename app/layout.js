import { ErrorReporter } from '@/components/error-reporter'
import { RouteProgress } from '@/components/route-progress'
import './globals.css'
import { Geist, Geist_Mono } from 'next/font/google'
import { MotionProvider } from '@/components/motion-provider'
import { BrandProvider } from '@/components/brand-provider'
import { AuthProvider } from '@/lib/auth'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from '@/components/theme-provider'
import { GlobalSearch } from '@/components/global-search'
import { getAppUrl } from '@/lib/url-builder'

// Force all routes to render at request time (SSR), not at build time (SSG).
// Every page depends on client-side context providers (Auth, Brand) that
// aren't available during static prerendering.
export const dynamic = 'force-dynamic'

// Self-hosted at build time by next/font: no render-blocking font request.
const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata = {
  title: 'BGM — Best Gym Manager | Gym Management Software for India',
  description: 'Your gym runs. BGM handles the rest. Gym management software for memberships, QR attendance, trainers, payments, live gym traffic and member progress, built for gyms in India.',
  generator: 'Next.js',
  applicationName: 'BGM',
  keywords: ['BGM', 'Best Gym Manager', 'gym management software', 'gym software India', 'gym membership management', 'gym attendance app', 'fitness centre software'],
  creator: 'BGM Technologies',
  publisher: 'BGM Technologies',
  metadataBase: new URL(getAppUrl()),
  // Each public page sets its own canonical address; none is set here, so pages
  // never claim to be copies of the homepage.
  icons: { icon: [{ url: '/icon.png', type: 'image/png' }], apple: [{ url: '/icon.png' }] },
  openGraph: {
    title: 'BGM — Best Gym Manager | Gym Management Software for India',
    description: 'Your gym runs. BGM handles the rest. Gym management software for memberships, QR attendance, trainers, payments, live gym traffic and member progress, built for gyms in India.',
    url: getAppUrl(),
    siteName: 'BGM',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'BGM — Best Gym Manager. Your gym runs. BGM handles the rest.' }],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BGM — Best Gym Manager | Gym Management Software for India',
    description: 'Your gym runs. BGM handles the rest. Gym management software for memberships, QR attendance, trainers, payments, live gym traffic and member progress, built for gyms in India.',
    images: ['/og-image.png'],
  }
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#09090b' },
    { media: '(prefers-color-scheme: light)', color: '#f7f7f8' },
  ],
}

export default function RootLayout({ children }) {
  return (
    <html lang="en-IN" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          <MotionProvider>
            <AuthProvider>
              <BrandProvider>
                <RouteProgress />
                <ErrorReporter />
                {children}
                <GlobalSearch />
                <Toaster position="bottom-right" />
              </BrandProvider>
            </AuthProvider>
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
