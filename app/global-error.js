'use client'
import { useEffect } from 'react'
import { reportError } from '@/lib/report-error'

// Replaces the whole page (including the root layout), so it carries its own styles.
export default function GlobalError({ error, reset }) {
    useEffect(() => { reportError(error, { source: 'boundary' }) }, [error])
    return (
        <html lang="en">
            <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0b0b0f', color: '#f4f4f5', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', padding: 24, textAlign: 'center' }}>
                <main style={{ maxWidth: 420 }}>
                    <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Something went wrong</h1>
                    <p style={{ color: '#a1a1aa', lineHeight: 1.5, margin: '0 0 24px' }}>BGM couldn&apos;t load this page. Nothing you saved is lost, and we&apos;ve been notified automatically.</p>
                    <button onClick={() => reset()} style={{ background: '#f4f4f5', color: '#0b0b0f', border: 0, borderRadius: 10, padding: '12px 22px', fontWeight: 600, fontSize: 15, cursor: 'pointer' }}>Try again</button>
                    {error?.digest && <p style={{ color: '#71717a', fontSize: 11, marginTop: 16 }}>Reference: {error.digest}</p>}
                </main>
            </body>
        </html>
    )
}
