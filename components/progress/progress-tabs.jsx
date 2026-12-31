'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Plus, BookOpen, Trophy, History, Zap } from 'lucide-react'

const TABS = [
  { href: '/portal/progress', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/portal/progress/quick', label: 'Quick PB', icon: Zap },
  { href: '/portal/progress/log', label: 'Log workout', icon: Plus },
  { href: '/portal/progress/exercises', label: 'Exercises & tips', icon: BookOpen },
  { href: '/portal/progress/records', label: 'Personal bests', icon: Trophy },
  { href: '/portal/progress/history', label: 'History', icon: History },
]

/** Section navigation inside BGM Progress; scrolls sideways on small phones. */
export function ProgressTabs() {
  const path = usePathname()
  return (
    <nav aria-label="BGM Progress" className="-mx-4 sm:mx-0 mb-5 overflow-x-auto no-scrollbar">
      <div className="flex gap-1.5 px-4 sm:px-0 min-w-max">
        {TABS.map(t => {
          const active = t.exact ? path === t.href : path.startsWith(t.href)
          const Icon = t.icon
          return (
            <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[13px] font-medium border transition-colors ${active ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:text-foreground hover:border-ring/50'}`}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />{t.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

export const TAGLINE = 'Your strength. Your progress.'
