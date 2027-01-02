import { getAppUrl } from '@/lib/url-builder'

// Public pages (the BGM homepage and published gym websites under /s/) may be
// indexed; signed-in areas and APIs are not useful to search engines.
export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard', '/members', '/portal', '/trainer', '/super-admin', '/settings', '/website-studio', '/receipt', '/checkin', '/checkout'] }],
    host: getAppUrl(),
    sitemap: `${getAppUrl()}/sitemap.xml`,
  }
}
