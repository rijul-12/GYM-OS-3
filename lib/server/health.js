// Live health checks (server only), shared by /api/health and the Super Admin page.
import { adminDb } from '@/lib/firebase/server'
import { recentErrorCount } from '@/lib/server/errors'

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

/** Database round trip: one tiny read. */
export async function checkDatabase() {
  if (!adminDb) return { ok: false, detail: 'Not configured' }
  const t = Date.now()
  try {
    await withTimeout(adminDb.collection('platform_settings').doc('feature_flags').get(), 4000)
    const ms = Date.now() - t
    return { ok: true, ms, detail: `Responded in ${ms} ms` }
  } catch (e) {
    return { ok: false, detail: e.message === 'timeout' ? 'No answer within 4 seconds' : `Failed: ${e.code || e.message}` }
  }
}

/** The daily job (reminders, auto check-out) should have run in the last 26 hours. */
export async function checkDailyJob() {
  if (!adminDb) return { ok: false, detail: 'Database not configured' }
  try {
    const snap = await withTimeout(adminDb.collection('platform_status').doc('daily_job').get(), 4000)
    const last = snap.exists ? snap.data().lastRunAt : null
    if (!last) return { ok: false, lastRunAt: null, detail: 'No run recorded yet. Runs are recorded from this release on; check again tomorrow after 7:00 am IST.' }
    const hours = (Date.now() - new Date(last).getTime()) / 3600000
    return { ok: hours < 26, lastRunAt: last, detail: `Last ran ${hours < 1 ? 'less than an hour' : `${Math.round(hours)} hours`} ago${hours >= 26 ? '. It should run every morning at 7:00 am IST; check the scheduler.' : ''}` }
  } catch (e) {
    return { ok: false, detail: `Could not read: ${e.message}` }
  }
}

export async function checkErrors() {
  const n = await recentErrorCount(1)
  if (n === null) return { ok: true, count: null, detail: 'Unknown' }
  return { ok: n < 50, count: n, detail: `${n} error${n === 1 ? '' : 's'} in the last 24 hours` }
}

export function buildInfo() {
  return {
    version: (process.env.AWS_COMMIT_ID || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT || '').slice(0, 7) || null,
    host: process.env.AWS_APP_ID || process.env.AWS_BRANCH ? 'aws-amplify' : process.env.VERCEL ? 'vercel' : 'other',
  }
}
