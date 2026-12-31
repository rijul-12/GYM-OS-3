import { NextResponse } from 'next/server'

// -----------------------------------------------------------------------
// Routing middleware.
//
// This layer only decides where to send the browser. It reads the role claim
// from the session JWT WITHOUT verifying the signature (the Edge runtime has
// no Admin SDK), so it is a UX convenience and NOT a security boundary.
// Every Server Component and Server Action verifies the cookie with the
// Firebase Admin SDK before returning or changing any data.
// -----------------------------------------------------------------------

const SESSION_COOKIE = 'gymos_session'

const ROLE_HOMES = {
    super_admin: '/super-admin',
    owner: '/dashboard',
    trainer: '/trainer',
    member: '/portal',
}

const OWNER_PREFIXES = ['/dashboard', '/analytics', '/members', '/branding', '/plans', '/settings', '/occupancy', '/attendance-logs', '/attendance-integrations', '/attendance-sync', '/trainers', '/equipments', '/onboarding', '/website-studio']

const startsWithSegment = (pathname, prefix) => pathname === prefix || pathname.startsWith(prefix + '/')

function readClaims(token) {
    try {
        const parts = token.split('.')
        if (parts.length !== 3) return null
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
        const json = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
        const claims = JSON.parse(json)
        if (!claims.exp || claims.exp * 1000 < Date.now()) return null
        if (!ROLE_HOMES[claims.role]) return null
        return { role: claims.role }
    } catch {
        return null
    }
}

// Write freeze for a data migration or a rollback (BGM_AWS_ROLLBACK_PLAN.md).
// With MAINTENANCE_MODE=on every page and API answers 503, so nothing can be
// written; Razorpay and other callers retry later. Set it, then redeploy.
const MAINTENANCE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BGM is being upgraded</title><style>body{font-family:system-ui,sans-serif;background:#0b0b0f;color:#f4f4f5;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}p{color:#a1a1aa;max-width:28rem;line-height:1.5}</style></head><body><main><h1>BGM is being upgraded</h1><p>We'll be back in a few minutes. Nothing you've saved is affected. Please try again shortly.</p></main></body></html>`

export function maintenanceResponse(request) {
    if (process.env.MAINTENANCE_MODE !== 'on') return null
    const headers = { 'retry-after': '600', 'cache-control': 'no-store' }
    if (request.nextUrl.pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'BGM is being upgraded. Please retry shortly.' }, { status: 503, headers })
    }
    return new NextResponse(MAINTENANCE_HTML, { status: 503, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } })
}

export function middleware(request) {
    const frozen = maintenanceResponse(request)
    if (frozen) return frozen
    const { pathname } = request.nextUrl
    // API routes pass through the freeze check only.
    if (pathname.startsWith('/api/')) return NextResponse.next()
    const token = request.cookies.get(SESSION_COOKIE)?.value
    const session = token ? readClaims(token) : null

    const zone = {
        super_admin: startsWithSegment(pathname, '/super-admin'),
        owner: OWNER_PREFIXES.some(p => startsWithSegment(pathname, p)),
        trainer: startsWithSegment(pathname, '/trainer'),
        member: startsWithSegment(pathname, '/portal'),
    }
    const isProtected = zone.super_admin || zone.owner || zone.trainer || zone.member

    if (!session && isProtected) {
        const loginUrl = new URL('/login', request.url)
        loginUrl.searchParams.set('next', pathname)
        const res = NextResponse.redirect(loginUrl)
        if (token) res.cookies.delete(SESSION_COOKIE) // expired / legacy cookie
        return res
    }

    if (session) {
        const home = ROLE_HOMES[session.role]
        if (pathname === '/login') {
            // The server rejected this cookie (revoked, account removed, gym suspended):
            // drop it here instead of bouncing between /login and the portal.
            if (request.nextUrl.searchParams.get('expired') === '1') {
                const res = NextResponse.next()
                res.cookies.delete(SESSION_COOKIE)
                return res
            }
            return NextResponse.redirect(new URL(home, request.url))
        }
        if (zone.super_admin && session.role !== 'super_admin') return NextResponse.redirect(new URL(home, request.url))
        if (zone.owner && session.role !== 'owner') return NextResponse.redirect(new URL(home, request.url))
        if (zone.trainer && session.role !== 'trainer') return NextResponse.redirect(new URL(home, request.url))
        if (zone.member && session.role !== 'member') return NextResponse.redirect(new URL(home, request.url))
    }

    return NextResponse.next()
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|images|manifest.webmanifest).*)'],
}
