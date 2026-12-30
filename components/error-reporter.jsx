'use client'
import { useEffect } from 'react'
import { reportError } from '@/lib/report-error'

/** Reports uncaught browser errors and unhandled promise rejections. Renders nothing. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e) => reportError(e.error || { message: e.message, stack: `at ${e.filename}:${e.lineno}:${e.colno}` })
    const onRejection = (e) => reportError(e.reason instanceof Error ? e.reason : { message: `Unhandled rejection: ${String(e.reason).slice(0, 300)}` })
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection) }
  }, [])
  return null
}
