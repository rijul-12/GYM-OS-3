// A gym's own Razorpay account, used for members paying that gym. Money goes
// straight to the gym; BGM never holds it. The key secret (and optional
// webhook secret) are stored encrypted in gym_payment_gateways/{gymId},
// which only server code can read (Firestore rules deny all client access).
import { adminDb } from '@/lib/firebase/server'
import { seal, open, secretBoxReady } from '@/lib/server/secret-box'
import { razorpayClient } from '@/lib/server/razorpay-api'

export const GATEWAYS = 'gym_payment_gateways'
export const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,40}$/
export const KEY_SECRET = /^[A-Za-z0-9]{12,64}$/
export const WEBHOOK_SECRET = /^[\x21-\x7e]{8,128}$/

export const gatewayMode = (keyId) => (String(keyId).startsWith('rzp_live_') ? 'live' : 'test')

/** What the owner may see: never the secrets. */
export async function getGatewayView(gymId) {
    if (!adminDb) return { connected: false }
    const s = await adminDb.collection(GATEWAYS).doc(gymId).get()
    if (!s.exists) return { connected: false }
    const g = s.data()
    return {
        connected: true, provider: 'razorpay', keyId: g.keyId, mode: gatewayMode(g.keyId), enabled: g.enabled !== false,
        webhookConfigured: !!g.webhookSecretEnc, connectedAt: g.connectedAt || null, lastWebhookAt: g.lastWebhookAt || null,
    }
}

export async function saveGateway(gymId, uid, { keyId, keySecret, webhookSecret }) {
    const now = new Date().toISOString()
    await adminDb.collection(GATEWAYS).doc(gymId).set({
        gymId, provider: 'razorpay', keyId, keySecretEnc: seal(keySecret),
        webhookSecretEnc: webhookSecret ? seal(webhookSecret) : null,
        enabled: true, connectedAt: now, connectedBy: uid, updatedAt: now,
    })
}

export async function setWebhookSecret(gymId, secret) {
    await adminDb.collection(GATEWAYS).doc(gymId).update({ webhookSecretEnc: secret ? seal(secret) : null, updatedAt: new Date().toISOString() })
}

export async function setGatewayEnabled(gymId, enabled) {
    await adminDb.collection(GATEWAYS).doc(gymId).update({ enabled: !!enabled, updatedAt: new Date().toISOString() })
}

export async function removeGateway(gymId) {
    await adminDb.collection(GATEWAYS).doc(gymId).delete()
}

/**
 * Decrypted credentials, or null. `forNewPayments` requires the gateway to be
 * switched on; confirming a payment that was already started does not.
 */
export async function loadGymCreds(gymId, { forNewPayments = true } = {}) {
    if (!adminDb || !secretBoxReady()) return null
    const s = await adminDb.collection(GATEWAYS).doc(gymId).get()
    if (!s.exists) return null
    const g = s.data()
    if (forNewPayments && g.enabled === false) return null
    try {
        const keySecret = open(g.keySecretEnc)
        const webhookSecret = g.webhookSecretEnc ? open(g.webhookSecretEnc) : null
        return { keyId: g.keyId, keySecret, webhookSecret, client: razorpayClient({ keyId: g.keyId, keySecret }) }
    } catch {
        return null
    }
}

export async function touchWebhook(gymId) {
    await adminDb.collection(GATEWAYS).doc(gymId).update({ lastWebhookAt: new Date().toISOString() }).catch(() => { })
}
