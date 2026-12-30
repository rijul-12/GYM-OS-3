import { NextResponse } from 'next/server'
import { recordError } from '@/lib/server/errors'
import { hit, clientIp } from '@/lib/server/rate-limit'
import { getSession } from '@/lib/server/session'

export const dynamic = 'force-dynamic'

/** Browser error reports (components/error-reporter.jsx). Same-origin only, small, rate-limited. */
export async function POST(req) {
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  if (origin && host && new URL(origin).host !== host) return new NextResponse(null, { status: 403 })
  const text = await req.text()
  if (text.length > 8000) return new NextResponse(null, { status: 413 })
  let body
  try { body = JSON.parse(text) } catch { return new NextResponse(null, { status: 400 }) }
  if (!body || typeof body.message !== 'string') return new NextResponse(null, { status: 400 })
  const limited = await hit('error-report', await clientIp(), { limit: 30, windowSeconds: 600 })
  if (!limited.ok) return new NextResponse(null, { status: 429 })
  let session = null
  try { session = await getSession() } catch { }
  await recordError({
    source: body.source === 'boundary' ? 'boundary' : 'client',
    message: body.message, stack: typeof body.stack === 'string' ? body.stack : '',
    digest: body.digest, path: body.path, userAgent: req.headers.get('user-agent'),
    role: session?.role, gymId: session?.gymId,
  })
  return new NextResponse(null, { status: 204 })
}
