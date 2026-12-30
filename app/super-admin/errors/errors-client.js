'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, Empty } from '@/components/ui-kit'
import { setErrorResolved } from '@/actions/db/ops'

const ago = (iso) => {
  if (!iso) return ''
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`
}
const SOURCE = { client: 'Browser', boundary: 'Page crash', server: 'Server' }

export default function ErrorsClient({ data, status }) {
  const router = useRouter()
  const [open, setOpen] = useState(null)
  const [pending, start] = useTransition()
  const max = Math.max(1, ...data.daily.map(d => d.count))
  const total7 = data.daily.reduce((n, d) => n + d.count, 0)
  const toggle = (g) => start(async () => {
    const res = await setErrorResolved(g.id, !g.resolved)
    if (res?.success) { toast.success(g.resolved ? 'Reopened' : 'Marked as fixed'); router.refresh() } else toast.error(res?.error || 'Could not update.')
  })
  return (
    <div className="space-y-4">
      <Card title="Last 7 days" subtitle={`${total7} error${total7 === 1 ? '' : 's'} recorded`}>
        <div className="flex items-end gap-2 h-24" role="img" aria-label={`Errors per day: ${data.daily.map(d => `${d.day} ${d.count}`).join(', ')}`}>
          {data.daily.map(d => (
            <div key={d.day} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <span className="text-[10px] tabular-nums text-muted-foreground">{d.count || ''}</span>
              <div className={`w-full rounded-t ${d.count ? 'bg-destructive/70' : 'bg-muted'}`} style={{ height: `${Math.max(4, (d.count / max) * 64)}px` }} />
              <span className="text-[10px] text-muted-foreground">{new Date(d.day + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex gap-2" role="tablist">
        {[['open', 'Open', data.counts.open], ['resolved', 'Fixed', data.counts.resolved]].map(([k, label, n]) => (
          <Link key={k} href={k === 'open' ? '/super-admin/errors' : '/super-admin/errors?status=resolved'} role="tab" aria-selected={status === k}
            className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-full text-sm border ${status === k ? 'bg-foreground text-background border-foreground' : 'border-border hover:bg-accent'}`}>{label} <span className="opacity-70 tabular-nums">{n}</span></Link>
        ))}
      </div>

      {data.groups.length === 0 ? (
        <Empty title={status === "open" ? "No open errors" : "Nothing marked as fixed yet"} hint={status === 'open' ? 'When something breaks for a user, it shows up here within seconds.' : 'Errors you mark as fixed move here, and reopen by themselves if they happen again.'} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="error-list">
          {data.groups.map(g => (
            <li key={g.id} className="px-4 py-3 text-sm">
              <div className="flex items-start gap-3">
                <button onClick={() => setOpen(open === g.id ? null : g.id)} className="flex-1 min-w-0 text-left" aria-expanded={open === g.id}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] rounded-full px-2 py-0.5 bg-muted text-muted-foreground">{SOURCE[g.source] || g.source}</span>
                    <span className="text-[11px] tabular-nums text-destructive font-medium">{g.count}×</span>
                    {g.reopenedAt && !g.resolved && <span className="text-[11px] text-warning">came back</span>}
                    <span className="text-[11px] text-muted-foreground">last {ago(g.lastSeen)}{g.lastPath ? ` · ${g.lastPath}` : ''}</span>
                  </div>
                  <div className="font-medium mt-1 break-words">{g.message}</div>
                </button>
                <ChevronDown className={`h-4 w-4 mt-1 shrink-0 text-muted-foreground transition-transform ${open === g.id ? 'rotate-180' : ''}`} aria-hidden="true" />
              </div>
              {open === g.id && (
                <div className="mt-3 space-y-2">
                  <div className="text-[11px] text-muted-foreground">First seen {ago(g.firstSeen)}{g.roles?.length ? ` · roles: ${g.roles.join(', ')}` : ''}{g.gyms?.length ? ` · ${g.gyms.length} gym${g.gyms.length === 1 ? '' : 's'}` : ''}{g.lastDigest ? ` · ref ${g.lastDigest}` : ''}</div>
                  {g.sampleStack && <pre className="text-[11px] leading-relaxed bg-muted/60 rounded-lg p-3 overflow-x-auto max-h-56">{g.sampleStack}</pre>}
                  {g.lastBrowser && <div className="text-[11px] text-muted-foreground break-all">{g.lastBrowser}</div>}
                  <Button variant="outline" className="h-9" disabled={pending} onClick={() => toggle(g)} data-testid="error-toggle">{g.resolved ? 'Reopen' : 'Mark as fixed'}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Personal details (e-mails, phone numbers, ids) are removed before errors are stored.</p>
    </div>
  )
}
