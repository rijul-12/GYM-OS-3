'use client'
import { useEffect } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { reportError } from '@/lib/report-error'

export default function ErrorBoundary({ error, reset }) {
    useEffect(() => { reportError(error, { source: 'boundary' }) }, [error])
    return (
        <div className="flex flex-col items-center justify-center min-h-[400px] h-full p-6 text-center">
            <div className="rounded-2xl border border-border bg-card p-8 max-w-md w-full">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 mb-5">
                    <AlertCircle className="h-6 w-6 text-destructive" />
                </div>
                <h2 className="text-xl font-display font-semibold text-foreground mb-2">Something went wrong</h2>
                <p className="text-sm text-muted-foreground mb-6">This part of the page couldn&apos;t load. Nothing you saved is lost. We&apos;ve been notified automatically.</p>
                <button onClick={() => reset()} className="w-full flex items-center justify-center gap-2 h-11 rounded-lg bg-foreground text-background font-medium hover:opacity-90 transition">
                    <RefreshCw className="h-4 w-4" /> Try again
                </button>
                {error?.digest && <p className="text-[11px] text-muted-foreground mt-4">Reference: <span className="font-mono">{error.digest}</span></p>}
            </div>
        </div>
    )
}
