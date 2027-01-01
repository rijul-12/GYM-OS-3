'use server'
// Super Admin: BGM's own Razorpay account, used when gyms pay their BGM
// subscription. Stored encrypted (lib/server/gym-gateway.js), never shown again.
import { revalidatePath } from 'next/cache'
import { adminDb } from '@/lib/firebase/server'
import { authorize, UNAUTHORIZED, NO_DB, audit, plain } from '@/lib/server/session'
import { hit } from '@/lib/server/rate-limit'
import { secretBoxReady } from '@/lib/server/secret-box'
import { checkKeys } from '@/lib/server/razorpay-api'
import { KEY_ID, KEY_SECRET, WEBHOOK_SECRET, getBgmGatewayView, saveBgmGateway, setBgmWebhookSecret, removeBgmGateway } from '@/lib/server/gym-gateway'
import { getAppUrl } from '@/lib/url-builder'

async function admin() {
    const session = await authorize('super_admin')
    if (!session) return { fail: UNAUTHORIZED }
    if (!adminDb) return { fail: NO_DB }
    return { session }
}

const fromEnv = () => !!(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)

export async function getBgmPaymentSetup() {
    const { fail } = await admin()
    if (fail) return fail
    return plain({ gateway: await getBgmGatewayView(), encryptionReady: secretBoxReady(), envConfigured: fromEnv(), webhookUrl: `${getAppUrl()}/api/webhooks/razorpay` })
}

export async function connectBgmRazorpay({ keyId, keySecret, webhookSecret } = {}) {
    const { fail, session } = await admin()
    if (fail) return fail
    if (!secretBoxReady()) return { error: 'PAYMENT_KEYS_SECRET is missing or shorter than 32 characters in AWS, so keys cannot be stored safely.' }
    if (!(await hit('bgm_gateway_connect', session.uid, { limit: 10, windowSeconds: 3600 })).ok) return { error: 'Too many attempts. Please wait a few minutes.' }
    const id = String(keyId || '').trim(), secret = String(keySecret || '').trim(), hook = String(webhookSecret || '').trim()
    if (!KEY_ID.test(id)) return { error: 'The Key ID should look like rzp_live_… or rzp_test_…', field: 'keyId' }
    if (!KEY_SECRET.test(secret)) return { error: 'The Key Secret looks incomplete. Copy it again from Razorpay.', field: 'keySecret' }
    if (hook && !WEBHOOK_SECRET.test(hook)) return { error: 'The webhook secret must be 8–128 characters without spaces.', field: 'webhookSecret' }
    const check = await checkKeys({ keyId: id, keySecret: secret })
    if (!check.ok) return check.reason === 'invalid'
        ? { error: 'Razorpay did not accept these keys. Check that the Key ID and Key Secret belong together.', field: 'keySecret' }
        : { error: 'Could not reach Razorpay to check the keys. Please try again in a minute.' }
    await saveBgmGateway(session.uid, { keyId: id, keySecret: secret, webhookSecret: hook || null })
    await audit(session, 'BGM_PAYMENT_GATEWAY_CONNECTED', { provider: 'razorpay', keyId: id })
    revalidatePath('/dashboard/subscription')
    return plain({ success: true, gateway: await getBgmGatewayView() })
}

export async function saveBgmWebhookSecret(secret) {
    const { fail, session } = await admin()
    if (fail) return fail
    if (!(await getBgmGatewayView()).connected) return { error: 'Connect Razorpay first.' }
    const s = String(secret || '').trim()
    if (s && !WEBHOOK_SECRET.test(s)) return { error: 'The webhook secret must be 8–128 characters without spaces.' }
    await setBgmWebhookSecret(s || null)
    await audit(session, 'BGM_PAYMENT_GATEWAY_WEBHOOK_SET', { set: !!s })
    return plain({ success: true, gateway: await getBgmGatewayView() })
}

export async function disconnectBgmRazorpay() {
    const { fail, session } = await admin()
    if (fail) return fail
    await removeBgmGateway()
    await audit(session, 'BGM_PAYMENT_GATEWAY_DISCONNECTED', {})
    revalidatePath('/dashboard/subscription')
    return { success: true }
}
