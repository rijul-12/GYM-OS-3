'use client'
import { Home, Radio, Sparkles, Calendar, User, CreditCard, BadgeCheck, CalendarDays, Dumbbell } from 'lucide-react'
import { AppShell } from './app-shell'
import { usePortalFlags } from './portal-flags'

const PROGRESS = { href: '/portal/progress', label: 'BGM Progress', icon: Dumbbell }

const NAV = [
  { href: '/portal', label: 'Home', icon: Home },
  { href: '/portal/schedule', label: 'Workout Schedule', icon: CalendarDays },
  { href: '/portal/live', label: 'Live Gym', icon: Radio },
  { href: '/portal/attendance', label: 'Attendance', icon: Calendar },
  { href: '/portal/membership', label: 'Membership', icon: BadgeCheck },
  { href: '/portal/billing', label: 'Payments & Dues', icon: CreditCard },
  { href: '/portal/insights', label: 'GymAI', icon: Sparkles },
  { href: '/portal/profile', label: 'Profile', icon: User },
]
const NAV_WITH_PROGRESS = [NAV[0], PROGRESS, ...NAV.slice(1)]

const TABS = [
  { href: '/portal', label: 'Home', icon: Home },
  { href: '/portal/live', label: 'Live', icon: Radio },
  { href: '/portal/schedule', label: 'Plan', icon: CalendarDays },
  { href: '/portal/billing', label: 'Pay', icon: CreditCard },
  { href: '/portal/profile', label: 'Me', icon: User },
]
// With BGM Progress on, it takes the middle tab; Payments stays in the menu (dues also show on Home).
const TABS_WITH_PROGRESS = [TABS[0], TABS[1], { ...PROGRESS, label: 'Progress' }, TABS[2], TABS[4]]

export function PortalShell({ hideTitleOnDesktop, ...props }) {
  const { progress } = usePortalFlags()
  return <AppShell nav={progress ? NAV_WITH_PROGRESS : NAV} tabs={progress ? TABS_WITH_PROGRESS : TABS} home="/portal" profileHref="/portal/profile" {...props} title={props.title || 'Home'} />
}
