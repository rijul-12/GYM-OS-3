// Minimal Razorpay REST client (server only). Used for BGM's own account
// (gyms paying BGM) and for each gym's own account (members paying the gym).
// Only the calls BGM needs: create an order, fetch / capture a payment,
// list an order's payments, and a read-only call to check keys.
//
// RAZORPAY_API_BASE_FOR_TESTS points the client at a local fake Razorpay in
// the end-to-end tests. It must never be set in production.

const BASE = () => (process.env.RAZORPAY_API_BASE_FOR_TESTS || 'https://api.razorpay.com/v1').replace(/\/$/, '')

export class RazorpayError extends Error {
    constructor(message, status, description) { super(message); this.status = status; this.error = { description } }
}

async function request({ keyId, keySecret }, method, path, body) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 15000)
    let res
    try {
        res = await fetch(`${BASE()}${path}`, {
            method,
            headers: {
                Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
            signal: ctrl.signal,
            cache: 'no-store',
        })
    } catch (e) {
        throw new RazorpayError(e.name === 'AbortError' ? 'Razorpay did not respond in time' : 'Could not reach Razorpay', 0, null)
    } finally { clearTimeout(timer) }
    let data = null
    try { data = await res.json() } catch { /* empty body */ }
    if (!res.ok) throw new RazorpayError(data?.error?.description || `Razorpay error ${res.status}`, res.status, data?.error?.description || null)
    return data
}

/** A client bound to one Razorpay account's keys. */
export function razorpayClient(creds) {
    return {
        orders: {
            create: (o) => request(creds, 'POST', '/orders', o),
            fetchPayments: (orderId) => request(creds, 'GET', `/orders/${encodeURIComponent(orderId)}/payments`),
        },
        payments: {
            fetch: (id) => request(creds, 'GET', `/payments/${encodeURIComponent(id)}`),
            capture: (id, amount, currency = 'INR') => request(creds, 'POST', `/payments/${encodeURIComponent(id)}/capture`, { amount, currency }),
        },
    }
}

/** Checks a key pair with a harmless read. Returns { ok } or { ok: false, reason: 'invalid' | 'unreachable' }. */
export async function checkKeys(creds) {
    try {
        await request(creds, 'GET', '/orders?count=1')
        return { ok: true }
    } catch (e) {
        if (e.status === 401 || e.status === 403) return { ok: false, reason: 'invalid' }
        return { ok: false, reason: 'unreachable' }
    }
}
