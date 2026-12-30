import { NextResponse } from 'next/server'
import { checkDatabase, checkDailyJob, checkErrors, buildInfo } from '@/lib/server/health'

export const dynamic = 'force-dynamic'

// Health check for uptime monitors.
//   GET /api/health  → 200 {"status":"ok"} when the app and database answer, 503 otherwise.
// With "Authorization: Bearer <CRON_SECRET>" it also reports the daily job and
// the error count. Never reveals configuration or secrets.
export async function GET(req) {
  const started = Date.now()
  const db = await checkDatabase()
  const body = { status: db.ok ? 'ok' : 'down', checks: { app: 'ok', database: db.ok ? 'ok' : 'down' }, time: new Date().toISOString(), ...buildInfo() }
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) {
    const [job, errors] = await Promise.all([checkDailyJob(), checkErrors()])
    body.details = { database: db, dailyJob: job, errors }
    if (db.ok && (!job.ok || !errors.ok)) body.status = 'degraded'
  }
  body.ms = Date.now() - started
  return NextResponse.json(body, { status: db.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } })
}

export async function HEAD() {
  const db = await checkDatabase()
  return new NextResponse(null, { status: db.ok ? 200 : 503, headers: { 'cache-control': 'no-store' } })
}
