'use client'
import { useEffect, useState } from 'react'

// Shown only if a wait runs long, so a slow load feels attended to.
const LINES = ['Loading your gym…', 'Fetching the latest numbers…', 'Almost there…']

function SlowNote() {
  const [i, setI] = useState(-1)
  useEffect(() => {
    const first = setTimeout(() => setI(0), 1800)
    const iv = setInterval(() => setI((n) => (n >= 0 ? Math.min(n + 1, LINES.length - 1) : n)), 2400)
    return () => { clearTimeout(first); clearInterval(iv) }
  }, [])
  if (i < 0) return null
  return (
    <div role="status" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 z-40 rounded-full border border-border bg-popover/95 backdrop-blur px-4 py-2 text-xs text-muted-foreground shadow-lg animate-fade-up">
      <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-primary animate-pulse align-middle" />{LINES[i]}
    </div>
  )
}

// Tell the top progress bar a placeholder is on screen, so it keeps running
// until the real page replaces it.
function useLoadingSignal() {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('bgm:loading', { detail: 1 }))
    return () => window.dispatchEvent(new CustomEvent('bgm:loading', { detail: -1 }))
  }, [])
}

const Bone = ({ className = '' }) => <div className={`skeleton rounded-lg ${className}`} />

/**
 * Loading placeholder shaped like the app: sidebar, header, banner, cards.
 * Fades in after a short delay, so fast page loads show nothing at all.
 * variant: "app" (owner, trainer, super admin) or "portal" (member, phone-first).
 */
export function PageSkeleton({ variant = 'app' }) {
  useLoadingSignal()
  const portal = variant === 'portal'
  return (
    <div className="skeleton-delay min-h-[100dvh] flex bg-background" aria-busy="true" aria-label="Loading">
      {!portal && (
        <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-border bg-card/40 p-4 gap-2">
          <div className="flex items-center gap-2.5 pb-4 mb-2 border-b border-border"><Bone className="h-8 w-8" /><Bone className="h-3.5 w-28" /></div>
          <div className="h-9 rounded-lg bg-brand-gradient opacity-25" />
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="flex items-center gap-3 h-9 px-3"><Bone className="h-4 w-4" /><Bone className="h-3 flex-1 max-w-[120px]" /></div>)}
        </aside>
      )}
      <main className="flex-1 min-w-0">
        <div className="h-16 border-b border-border px-4 sm:px-8 flex items-center gap-3">
          <Bone className="h-4 w-32" /><div className="flex-1" /><Bone className="h-8 w-8 rounded-full" />
        </div>
        <div className={`p-4 sm:p-8 mx-auto ${portal ? 'max-w-3xl' : 'max-w-[1440px]'} space-y-4`}>
          {/* Banner placeholder in brand colours so the page already feels like BGM. */}
          <div className="relative overflow-hidden rounded-2xl h-28 sm:h-32 bg-brand-gradient opacity-30">
            <div className="skeleton-sweep absolute inset-0" />
          </div>
          <div className={`grid gap-3 ${portal ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4 xl:grid-cols-6'}`}>
            {Array.from({ length: portal ? 2 : 6 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <Bone className="h-8 w-8" /><Bone className="h-3 w-20" /><Bone className="h-6 w-14" />
              </div>
            ))}
          </div>
          <div className={`grid gap-4 ${portal ? '' : 'lg:grid-cols-3'}`}>
            <div className="rounded-xl border border-border bg-card p-5 space-y-3"><Bone className="h-3 w-28" /><Bone className="h-8 w-16" /><Bone className="h-2 w-full" /></div>
            <div className={`rounded-xl border border-border bg-card p-5 space-y-3 ${portal ? '' : 'lg:col-span-2'}`}>
              <Bone className="h-3.5 w-40" />
              {Array.from({ length: 3 }).map((_, i) => <div key={i} className="flex items-center gap-3"><Bone className="h-8 w-8 rounded-full" /><div className="flex-1 space-y-1.5"><Bone className="h-3 w-1/2" /><Bone className="h-2.5 w-1/3" /></div></div>)}
            </div>
          </div>
        </div>
      </main>
      {portal && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-border bg-background/90 grid grid-cols-5 px-2 pt-2">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex flex-col items-center gap-1.5"><Bone className="h-5 w-5" /><Bone className="h-2 w-8" /></div>)}
        </nav>
      )}
      <SlowNote />
    </div>
  )
}

/** Small branded loader for public pages (homepage, sign-in, check-in). */
export function BrandLoader() {
  useLoadingSignal()
  return (
    <div className="skeleton-delay flex min-h-[60dvh] w-full items-center justify-center" aria-busy="true" aria-label="Loading">
      <div className="relative h-14 w-14">
        <div className="absolute inset-0 rounded-2xl bg-brand-gradient glow-brand animate-[breathe_1.6s_ease-in-out_infinite]" />
        <div className="absolute inset-0 flex items-center justify-center text-[13px] font-bold text-white">BGM</div>
      </div>
      <SlowNote />
    </div>
  )
}
