'use client'
import { Building2, BadgeCheck, Users, ScanLine, Wallet, TrendingUp } from 'lucide-react'
import Link from 'next/link'
import { SuperAdminShell } from '@/components/superadmin-shell'
import { Card, Stat, StatusBadge, formatDate, formatMoney } from '@/components/ui-kit'
import { RecentActivityTimeline } from '@/components/recent-activity'

export default function SuperAdminClient({ gyms, analytics: a }) {
  const pending = gyms.filter(g => g.status === 'Pending')
  const recent = gyms.slice(0, 6)
  return (
    <SuperAdminShell title="Platform Overview" subtitle="BGM — all gyms">
      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Gyms" value={a.totalGyms} hint={`${a.activeGyms} active · ${a.pendingGyms} pending`} icon={Building2} accent="red" />
        <Stat label="On trial / paying" value={`${a.trialGyms} / ${a.paidGyms}`} icon={BadgeCheck} accent="green" />
        <Stat label="Members" value={a.totalMembers} hint={`${a.totalTrainers} trainers`} icon={Users} accent="blue" />
        <Stat label="Check-ins today" value={a.todayAttendance} icon={ScanLine} accent="orange" />
        <Stat label="Collected this month" value={formatMoney(a.collectedThisMonth)} hint="Captured gym subscriptions" icon={Wallet} accent="violet" />
        <Stat label="Collected, 12 months" value={formatMoney(a.collectedLast12Months)} icon={TrendingUp} accent="amber" />
      </div>
      {pending.length > 0 && <Link href="/super-admin/gyms" className="mt-4 block rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm"><strong>{pending.length}</strong> gym{pending.length === 1 ? '' : 's'} waiting for approval →</Link>}
      <div className="grid lg:grid-cols-2 gap-4 mt-5">
        <Card title="Newest gyms" action={<Link href="/super-admin/gyms" className="text-xs text-muted-foreground hover:text-foreground">All gyms →</Link>}>
          {recent.length === 0 ? <div className="text-sm text-muted-foreground">No gyms have registered yet.</div> : (
            <ul className="divide-y divide-border -my-2">{recent.map(g => <li key={g.id} className="py-2.5 flex items-center justify-between gap-3 text-sm"><div className="min-w-0"><div className="truncate font-medium">{g.name}</div><div className="text-[11px] text-muted-foreground truncate">{g.members} members · joined {formatDate(g.createdAt)}</div></div><StatusBadge status={g.status} /></li>)}</ul>
          )}
        </Card>
        <RecentActivityTimeline limit={8} />
      </div>
    </SuperAdminShell>
  )
}
