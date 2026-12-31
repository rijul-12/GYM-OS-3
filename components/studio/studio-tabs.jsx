'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutGrid, PenLine, Inbox } from 'lucide-react'

const TABS = [
  { href: '/website-studio', label: 'Overview', icon: LayoutGrid },
  { href: '/website-studio/editor', label: 'Editor', icon: PenLine },
  { href: '/website-studio/enquiries', label: 'Enquiries', icon: Inbox },
]

export function StudioTabs({ pending = 0 }) {
  const path = usePathname()
  return (
    <nav aria-label="Website Studio" className="flex gap-1 p-1 rounded-xl bg-muted/60 border border-border w-full sm:w-fit mb-5 overflow-x-auto">
      {TABS.map(t => {
        const on = t.href === '/website-studio' ? path === t.href : path.startsWith(t.href)
        const I = t.icon
        return (
          <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            <I className="h-4 w-4" aria-hidden="true" />{t.label}
            {t.label === 'Enquiries' && pending > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center justify-center" data-testid="tab-pending">{pending}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
