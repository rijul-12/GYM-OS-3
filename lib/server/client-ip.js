// Pure helper, no imports, so it can be unit-tested and reused.

/**
 * Best-effort client IP, and the header it came from.
 *
 * - Behind Amazon CloudFront (AWS Amplify Hosting) `cloudfront-viewer-address`
 *   is written by CloudFront itself ("ip:port"), so a browser cannot forge it.
 *   CloudFront *appends* to any x-forwarded-for the browser sent, so the first
 *   x-forwarded-for entry is not trustworthy there.
 * - On Vercel, x-forwarded-for is overwritten by Vercel's edge, so its first
 *   entry is the client.
 */
export function pickClientIp(get) {
    const viewer = get('cloudfront-viewer-address')
    if (viewer) {
        const v = viewer.trim()
        // IPv4 "1.2.3.4:5678"; IPv6 "2001:db8::1:5678" (last colon separates the port)
        const ip = /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v) ? v.split(':')[0] : v.slice(0, v.lastIndexOf(':'))
        if (ip) return { ip: ip.slice(0, 64), source: 'cloudfront-viewer-address' }
    }
    const forwarded = get('x-forwarded-for')
    if (forwarded) return { ip: forwarded.split(',')[0].trim().slice(0, 64), source: 'x-forwarded-for (first entry)' }
    const real = get('x-real-ip')
    if (real) return { ip: real.trim().slice(0, 64), source: 'x-real-ip' }
    return { ip: 'unknown', source: 'none' }
}
