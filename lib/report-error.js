'use client'
// Sends a browser error to /api/errors. At most 10 reports per page load, and
// the same message only once, so a render loop cannot flood the tracker.
const sent = new Set()

export function reportError(error, extra = {}) {
  try {
    if (typeof window === 'undefined' || sent.size >= 10) return
    const message = String(error?.message || error || 'Unknown error').slice(0, 500)
    if (sent.has(message)) return
    sent.add(message)
    const body = JSON.stringify({
      message, stack: String(error?.stack || '').slice(0, 4000), digest: error?.digest || extra.digest,
      path: window.location.pathname, source: extra.source || 'client',
    })
    fetch('/api/errors', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => { })
  } catch { }
}
