import Link from 'next/link'
import { SuperAdminShell } from '@/components/superadmin-shell'
import { getPlatformHealth } from '@/actions/db/superadmin'
import { authorize } from '@/lib/server/session'
import { checkDatabase, checkDailyJob, checkErrors, buildInfo } from '@/lib/server/health'
import { getAppUrl } from '@/lib/url-builder'

export const metadata = { title: 'System Health' }
export const dynamic = 'force-dynamic'

function Row({ c, children }) {
  return (
    <li className="px-4 py-3 flex items-start gap-3 text-sm">
      <span className={`mt-1 h-2.5 w-2.5 rounded-full shrink-0 ${c.ok ? 'bg-emerald-400' : 'bg-destructive'}`} aria-label={c.ok ? 'OK' : 'Needs attention'} />
      <div className="min-w-0 flex-1"><div className="font-medium">{c.name}</div><div className="text-xs text-muted-foreground break-words">{c.detail}</div>{children}</div>
    </li>
  )
}

export default async function HealthPage() {
  const session = await authorize('super_admin')
  const [health, db, job, errors] = await Promise.all([
    getPlatformHealth(),
    session ? checkDatabase() : null,
    session ? checkDailyJob() : null,
    session ? checkErrors() : null,
  ])
  const checks = health?.checks || []
  const build = buildInfo()
  const live = session ? [
    { name: 'Database', ...db },
    { name: 'Daily job (reminders, auto check-out)', ...job },
    { name: 'Errors', ...errors, link: true },
  ] : []
  const allOk = live.every(c => c.ok)
  return (
    <SuperAdminShell title="System Health" subtitle="Live checks and configuration of this deployment">
      <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">Live checks <span className={`text-[11px] font-medium rounded-full px-2 py-0.5 ${allOk ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'}`}>{allOk ? 'All good' : 'Needs attention'}</span></h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card mb-2" data-testid="live-checks">
        {live.map(c => <Row key={c.name} c={c}>{c.link && <Link href="/super-admin/errors" className="text-xs underline underline-offset-2">Open the error list</Link>}</Row>)}
      </ul>
      <p className="text-xs text-muted-foreground mb-6">
        Checked just now{build.version ? ` · release ${build.version}` : ''}. For alerts when the site goes down, point a free uptime monitor at <span className="font-mono break-all">{getAppUrl()}/api/health</span>.
      </p>

      <h2 className="text-sm font-semibold mb-2">Configuration</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {checks.map(c => <Row key={c.name} c={c} />)}
      </ul>
      <p className="text-xs text-muted-foreground mt-3">Configuration checks report names of missing settings, never their values.</p>
    </SuperAdminShell>
  )
}
