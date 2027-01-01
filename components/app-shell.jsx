'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogOut, Menu, X, AlertTriangle, Clock } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { transition } from '@/lib/motion'
import { useBrand } from './brand-provider'
import { useAuth } from '@/lib/auth'
import { UserAvatar } from './user-avatar'
import { NotificationDropdown } from './notifications-dropdown'
import { FeedbackButton } from './feedback'
import { PrivacyButton, PrivacyBar } from './privacy-mode'

const ROLE_LABEL = { owner: 'Owner', trainer: 'Trainer', member: 'Member', super_admin: 'Super Admin' }

/**
 * Shared layout for all four portals: desktop sidebar, mobile drawer, sticky
 * header and (optionally) a bottom tab bar. Sign-out is reachable on every
 * screen size and always runs the real sign-out (Firebase + server session).
 */
export function AppShell({ children, title, subtitle, actions, nav, tabs = null, home, profileHref = null, showBanners = false, platformBrand = false }) {
  const pathname = usePathname()
  const { brand } = useBrand()
  const { signOut, user } = useAuth()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  // The item just tapped is highlighted at once, before its page has loaded.
  const [pendingHref, setPendingHref] = useState(null)

  useEffect(() => { setOpen(false); setPendingHref(null) }, [pathname])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [open])

  const doLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    try { await signOut() } finally {
      // Hard navigation drops every cached server component of the previous user.
      window.location.assign('/login')
    }
  }

  const matches = (path, href) => path === href || (href !== home && path.startsWith(href + '/'))
  const isActive = (href) => (pendingHref ? matches(pendingHref, href) : matches(pathname, href))
  const displayName = platformBrand ? 'BGM' : brand.gymName
  const logoText = platformBrand ? 'BGM' : (brand.logoText || String(brand.gymName || 'G').slice(0, 2).toUpperCase())

  const BrandMark = () => (
    <Link href={home} className="flex items-center gap-2.5 min-w-0">
      <div className="h-8 w-8 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-sm shadow-black/20 ring-1 ring-inset ring-white/15" style={{ background: brand.primaryColor }}>{logoText}</div>
      <div className="min-w-0 leading-tight">
        <div className="text-sm font-semibold tracking-tight truncate">{displayName}</div>
        <div className="text-[11px] text-muted-foreground mt-0.5">{ROLE_LABEL[user?.role] || ''}</div>
      </div>
    </Link>
  )

  // `scope` keeps the desktop sidebar and the phone drawer from sharing one
  // animated highlight.
  const NavList = ({ scope }) => (
    <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-px" aria-label="Main">
      {nav.map((item) => {
        const Icon = item.icon
        const active = isActive(item.href)
        return (
          <Link key={item.href} href={item.href} aria-current={matches(pathname, item.href) ? 'page' : undefined}
            onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; if (item.href !== pathname) setPendingHref(item.href); setOpen(false) }}
            className={`group relative flex items-center gap-3 px-3 h-10 lg:h-9 rounded-lg text-[13.5px] duration-150 ${active ? 'text-white' : 'text-muted-foreground hover:text-foreground hover:bg-accent/60 hover:translate-x-0.5'} transition-[color,background-color,transform]`}>
            {active && (
              <motion.span layoutId={`nav-active-${scope}`} transition={transition.base} className="absolute inset-0 rounded-lg bg-brand-gradient glow-brand" aria-hidden="true" />
            )}
            <Icon className="relative h-4 w-4 shrink-0" />
            <span className="relative font-medium truncate">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )

  const AccountFooter = () => (
    <div className="shrink-0 border-t border-border p-3 space-y-px pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-3 px-2 py-2 mb-1">
        <UserAvatar src={user?.photoURL} name={user?.name} size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-medium truncate">{user?.name || '—'}</div>
          <div className="text-[11.5px] text-muted-foreground truncate mt-0.5">{user?.email}</div>
        </div>
      </div>
      <FeedbackButton />
      <button type="button" onClick={doLogout} disabled={signingOut} data-testid="sign-out"
        className="w-full flex items-center gap-3 px-3 h-10 lg:h-9 rounded-lg text-[13.5px] text-muted-foreground hover:text-foreground hover:bg-accent/60 disabled:opacity-50 transition-colors duration-150">
        <LogOut className="h-4 w-4" /> {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:shadow-lg">Skip to content</a>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-border bg-card/40 sticky top-0 h-[100dvh]">
        <div className="px-4 h-16 flex items-center border-b border-border shrink-0"><BrandMark /></div>
        <NavList scope="side" />
        <AccountFooter />
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {open && (
          <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
            <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={() => setOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1, transition: transition.base }} exit={{ opacity: 0, transition: transition.exit }} />
            <motion.aside className="absolute inset-y-0 left-0 w-[min(84vw,300px)] bg-background border-r border-border shadow-2xl shadow-black/30 flex flex-col pt-[env(safe-area-inset-top)]"
              initial={{ x: '-100%' }} animate={{ x: 0, transition: transition.base }} exit={{ x: '-100%', transition: transition.exit }}>
              <div className="px-4 h-16 border-b border-border flex items-center justify-between gap-2 shrink-0">
                <BrandMark />
                <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="h-10 w-10 -mr-1 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent"><X className="h-5 w-5" /></button>
              </div>
              <NavList scope="drawer" />
              <AccountFooter />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <main id="main" className={`flex-1 min-w-0 ${tabs ? 'pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0' : ''}`}>
        <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 border-b border-border pt-[env(safe-area-inset-top)]">
          <div className="px-3 sm:px-8 min-h-16 py-2.5 flex items-center gap-2 sm:gap-4">
            <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="lg:hidden h-10 w-10 -ml-1 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent shrink-0"><Menu className="h-5 w-5" /></button>
            <div className="flex-1 min-w-0">
              <h1 className="text-[17px] sm:text-xl font-semibold tracking-tight truncate">{title}</h1>
              {subtitle && <p className="text-xs sm:text-[13px] text-muted-foreground truncate">{subtitle}</p>}
            </div>
            {actions && <div className="hidden sm:flex items-center gap-2 shrink-0">{actions}</div>}
            {user?.role === 'owner' && <PrivacyButton />}
            <NotificationDropdown />
            {profileHref
              ? <Link href={profileHref} aria-label="Profile" className="shrink-0 rounded-full transition-opacity hover:opacity-85"><UserAvatar src={user?.photoURL} name={user?.name} size={32} /></Link>
              : <UserAvatar src={user?.photoURL} name={user?.name} size={32} />}
          </div>
          {actions && <div className="sm:hidden px-3 pb-3 flex flex-wrap gap-2">{actions}</div>}
        </header>
        {user?.role === 'owner' && <PrivacyBar />}

        {showBanners && user?.readOnly && (
          <div className="bg-destructive/10 border-b border-destructive/20 px-4 sm:px-8 py-3 flex flex-col sm:flex-row gap-3 sm:items-center justify-between text-sm">
            <div className="flex items-center gap-3"><AlertTriangle className="h-5 w-5 text-destructive shrink-0" /><span className="font-medium">Your BGM subscription has ended. The account is read-only.</span></div>
            {user.role === 'owner' && <Link href="/dashboard/subscription" className="bg-primary hover:brightness-110 text-primary-foreground px-4 py-1.5 rounded-lg font-medium text-center shrink-0 transition">Renew now</Link>}
          </div>
        )}
        {showBanners && !user?.readOnly && user?.subscriptionPhase === 'Trial' && user?.role === 'owner' && user.daysRemaining !== null && user.daysRemaining <= 14 && (
          <div className="bg-warning/10 border-b border-warning/20 px-4 sm:px-8 py-2.5 flex flex-col sm:flex-row gap-2 sm:items-center justify-between text-sm">
            <div className="flex items-center gap-3"><Clock className="h-4 w-4 text-warning shrink-0" /><span>Free trial: <strong>{user.daysRemaining} day{user.daysRemaining === 1 ? '' : 's'}</strong> remaining.</span></div>
            <Link href="/dashboard/subscription" className="text-warning font-medium hover:underline shrink-0">View plans</Link>
          </div>
        )}

        {/* Keyed by route so each page fades in once on arrival (CSS only, so it
            never delays interaction; disabled by the reduce-motion setting). */}
        <div className="p-4 sm:p-8 max-w-[1440px] mx-auto animate-fade-up">{children}</div>
      </main>

      {tabs && (
        <nav aria-label="Primary" className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border bg-background/85 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-lg mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
            {tabs.map((t) => {
              const Icon = t.icon
              const active = isActive(t.href)
              return (
                <Link key={t.href} href={t.href} aria-current={matches(pathname, t.href) ? 'page' : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; if (t.href !== pathname) setPendingHref(t.href) }} className="relative flex flex-col items-center justify-center gap-1 py-2.5 min-h-[56px] transition-colors active:bg-accent/60">
                  {active && <motion.span layoutId="tab-active" transition={transition.base} className="absolute top-0 h-[2px] w-8 rounded-full" style={{ background: brand.primaryColor }} aria-hidden="true" />}
                  <Icon className={`h-5 w-5 transition-colors ${active ? '' : 'text-muted-foreground'}`} style={active ? { color: brand.primaryColor } : undefined} />
                  <span className={`text-[11px] font-medium ${active ? 'text-foreground' : 'text-muted-foreground'}`}>{t.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>
      )}
    </div>
  )
}
