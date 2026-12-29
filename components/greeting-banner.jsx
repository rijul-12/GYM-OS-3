'use client'
import { useEffect, useState } from 'react'

function greetingFor(h) { return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

/**
 * Brand-gradient welcome banner. The time-of-day greeting is chosen after the
 * page loads in the visitor's browser, so it matches their clock.
 */
export function GreetingBanner({ name, line, value, valueLabel, action = null, testId }) {
  const [hello, setHello] = useState('Welcome back')
  const [today, setToday] = useState('')
  useEffect(() => {
    const now = new Date()
    setHello(greetingFor(now.getHours()))
    setToday(now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }))
  }, [])
  const first = String(name || '').trim().split(/\s+/)[0]
  return (
    <section className="relative overflow-hidden rounded-2xl bg-brand-gradient sheen glow-brand text-white p-5 sm:p-6 mb-5" data-testid={testId}>
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
      <div aria-hidden="true" className="pointer-events-none absolute right-24 -bottom-24 h-40 w-40 rounded-full bg-black/10 blur-2xl" />
      <div className="relative flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13px] text-white/80 h-5">{today}</div>
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight break-words">{hello}{first ? `, ${first}` : ''}</h2>
          {line && <p className="mt-1 text-sm text-white/90">{line}</p>}
          {action && <div className="mt-3">{action}</div>}
        </div>
        {value !== undefined && value !== null && (
          <div className="shrink-0 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 backdrop-blur-sm px-4 py-3 text-center min-w-[84px]">
            <div className="font-display text-3xl sm:text-4xl font-bold tabular-nums leading-none">{value}</div>
            <div className="text-[11px] text-white/85 mt-1">{valueLabel}</div>
          </div>
        )}
      </div>
    </section>
  )
}
