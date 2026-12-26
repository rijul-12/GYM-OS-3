// Fixed-window rate limiter backed by Firestore (works across serverless instances).
// Server only. Documents live in `rate_limits/{hash}` and carry `expireAt`, so a
// Firestore TTL policy on that field removes old windows automatically.
import crypto from 'crypto'
import { headers } from 'next/headers'
import { adminDb } from '@/lib/firebase/server'
import { pickClientIp } from '@/lib/server/client-ip'

export async function clientIpInfo() {
    try {
        const h = await headers()
        return pickClientIp(name => h.get(name))
    } catch {
        return { ip: 'unknown', source: 'none' }
    }
}

export async function clientIp() {
    return (await clientIpInfo()).ip
}

/**
 * Counts one attempt for (action, key) and reports whether it is allowed.
 * Fails open (allows) if Firestore is unavailable, so an outage of the
 * limiter never locks legitimate users out.
 */
export async function hit(action, key, { limit, windowSeconds }) {
    if (!adminDb || !key) return { ok: true }
    const id = crypto.createHash('sha256').update(`${action}|${String(key).toLowerCase()}`).digest('hex')
    const ref = adminDb.collection('rate_limits').doc(id)
    const now = Date.now()
    try {
        return await adminDb.runTransaction(async (t) => {
            const snap = await t.get(ref)
            const d = snap.exists ? snap.data() : null
            const fresh = !d || now - d.windowStart >= windowSeconds * 1000
            const count = fresh ? 1 : d.count + 1
            const windowStart = fresh ? now : d.windowStart
            t.set(ref, { action, count, windowStart, expireAt: new Date(windowStart + windowSeconds * 1000) })
            if (count > limit) return { ok: false, retryAfter: Math.ceil((windowStart + windowSeconds * 1000 - now) / 1000) }
            return { ok: true }
        })
    } catch (e) {
        console.warn('rate limiter unavailable, allowing request:', e.code || e.message)
        return { ok: true }
    }
}

/** Applies several limits; returns the first refusal as a user-facing error. */
export async function enforce(checks) {
    for (const [action, key, opts] of checks) {
        const res = await hit(action, key, opts)
        if (!res.ok) {
            const mins = Math.max(1, Math.ceil(res.retryAfter / 60))
            return { error: `Too many attempts. Please try again in ${mins} minute${mins === 1 ? '' : 's'}.`, rateLimited: true }
        }
    }
    return null
}
