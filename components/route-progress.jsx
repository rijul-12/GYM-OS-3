'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Thin brand-gradient bar at the top of the screen that starts the instant an
 * internal link is clicked, creeps forward while the next page loads, and
 * finishes when the new page is shown. Purely visual: it never blocks clicks.
 */
export function RouteProgress() {
  const pathname = usePathname()
  const [state, setState] = useState({ on: false, pct: 0 })
  const timer = useRef(null)
  const safety = useRef(null)
  const current = useRef(pathname)

  const stop = useCallback(() => { clearInterval(timer.current); clearTimeout(safety.current) }, [])

  const placeholders = useRef(0)
  const finish = useCallback(() => {
    stop()
    setState((s) => (s.on ? { on: true, pct: 100 } : s))
    setTimeout(() => setState((s) => (s.pct === 100 ? { on: false, pct: 0 } : s)), 260)
  }, [stop])
  const start = useCallback(() => {
    stop()
    setState((s) => ({ on: true, pct: s.on && s.pct < 100 ? s.pct : 12 }))
    // Ease toward 90%: quick at first, slower as it goes, never "done" early.
    timer.current = setInterval(() => setState((s) => (s.on && s.pct < 90 ? { on: true, pct: s.pct + (90 - s.pct) * 0.12 } : s)), 180)
    safety.current = setTimeout(() => { stop(); setState({ on: false, pct: 0 }) }, 15000)
  }, [stop])

  // New address shown: finish, unless a loading placeholder is still up.
  useEffect(() => {
    current.current = pathname
    if (placeholders.current === 0) finish()
  }, [pathname, finish])

  // Placeholders announce themselves; the bar ends when the last one goes.
  useEffect(() => {
    const onLoading = (e) => {
      placeholders.current = Math.max(0, placeholders.current + e.detail)
      if (e.detail > 0) start(); else if (placeholders.current === 0) finish()
    }
    window.addEventListener('bgm:loading', onLoading)
    return () => window.removeEventListener('bgm:loading', onLoading)
  }, [start, finish])

  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target.closest?.('a[href]')
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      let url
      try { url = new URL(a.href, location.href) } catch { return }
      if (url.origin !== location.origin || url.pathname === current.current) return
      start()
    }
    document.addEventListener('click', onClick, true)
    return () => { document.removeEventListener('click', onClick, true); stop() }
  }, [start, stop])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[300] h-[3px]">
      <div
        className="h-full bg-brand-gradient shadow-[0_0_10px_hsl(var(--primary)/0.7)] transition-[width,opacity] duration-200 ease-out"
        style={{ width: `${state.pct}%`, opacity: state.on ? 1 : 0 }}
      />
    </div>
  )
}
