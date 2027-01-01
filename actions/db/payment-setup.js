'use server'
// Owner: how members pay the gym. Connecting the gym's own Razorpay account,
// and uploading the gym's payment QR image. (UPI ID, bank details and the
// payment link are ordinary settings saved with saveGymBrand.)
import crypto from 'crypto'
import { getPrivacy, hides } from '@/lib/server/privacy'
import { firebaseStorageBucket } from '@/lib/firebase/config'
import { revalidatePath } from 'next/cache'
import { adminDb, adminStorage } from '@/lib/firebase/server'
import { authorize, UNAUTHORIZED, NO_DB, audit, plain } from '@/lib/server/session'
import { hit } from '@/lib/server/rate-limit'
import { secretBoxReady } from '@/lib/server/secret-box'
import { checkKeys } from '@/lib/server/razorpay-api'
import { KEY_ID, KEY_SECRET, WEBHOOK_SECRET, getGatewayView, saveGateway, setWebhookSecret, setGatewayEnabled, removeGateway } from '@/lib/server/gym-gateway'
import { parseImageDataUrl, storageDownloadUrl } from '@/lib/server/uploads'
import { getAppUrl } from '@/lib/url-builder'

async function owner() {
    const session = await authorize('owner')
    if (!session) return { fail: UNAUTHORIZED }
    if (!adminDb) return { fail: NO_DB }
    return { session, gymId: session.gymId }
}

/** What the owner needs to see on the "Member payments" settings tab. */
export async function getPaymentSetup() {
    const { fail, gymId, session } = await owner()
    if (fail) return fail
    if (hides(await getPrivacy(session), 'finance')) return { privacyHidden: true }
    return plain({
        gateway: await getGatewayView(gymId),
        encryptionReady: secretBoxReady(),
        webhookUrl: `${getAppUrl()}/api/webhooks/razorpay/gym/${encodeURIComponent(gymId)}`,
    })
}

export async function connectRazorpay({ keyId, keySecret, webhookSecret } = {}) {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    if (!secretBoxReady()) return { error: 'Online payments are not available yet: BGM has not finished its security set-up (PAYMENT_KEYS_SECRET).' }
    if (!(await hit('gateway_connect', gymId, { limit: 10, windowSeconds: 3600 })).ok) return { error: 'Too many attempts. Please wait a few minutes.' }
    const id = String(keyId || '').trim(), secret = String(keySecret || '').trim(), hook = String(webhookSecret || '').trim()
    if (!KEY_ID.test(id)) return { error: 'The Key ID should look like rzp_live_… or rzp_test_…', field: 'keyId' }
    if (!KEY_SECRET.test(secret)) return { error: 'The Key Secret looks incomplete. Copy it again from Razorpay.', field: 'keySecret' }
    if (hook && !WEBHOOK_SECRET.test(hook)) return { error: 'The webhook secret must be 8–128 characters without spaces.', field: 'webhookSecret' }
    const check = await checkKeys({ keyId: id, keySecret: secret })
    if (!check.ok) return check.reason === 'invalid'
        ? { error: 'Razorpay did not accept these keys. Check that the Key ID and Key Secret belong together.', field: 'keySecret' }
        : { error: 'Could not reach Razorpay to check the keys. Please try again in a minute.' }
    await saveGateway(gymId, session.uid, { keyId: id, keySecret: secret, webhookSecret: hook || null })
    await audit(session, 'PAYMENT_GATEWAY_CONNECTED', { provider: 'razorpay', keyId: id })
    revalidatePath('/settings'); revalidatePath('/portal/billing')
    return plain({ success: true, gateway: await getGatewayView(gymId) })
}

export async function saveRazorpayWebhookSecret(secret) {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    const view = await getGatewayView(gymId)
    if (!view.connected) return { error: 'Connect Razorpay first.' }
    const s = String(secret || '').trim()
    if (s && !WEBHOOK_SECRET.test(s)) return { error: 'The webhook secret must be 8–128 characters without spaces.' }
    await setWebhookSecret(gymId, s || null)
    await audit(session, 'PAYMENT_GATEWAY_WEBHOOK_SET', { set: !!s })
    return plain({ success: true, gateway: await getGatewayView(gymId) })
}

export async function setRazorpayEnabled(enabled) {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    if (!(await getGatewayView(gymId)).connected) return { error: 'Connect Razorpay first.' }
    await setGatewayEnabled(gymId, !!enabled)
    await audit(session, 'PAYMENT_GATEWAY_TOGGLED', { enabled: !!enabled })
    revalidatePath('/portal/billing')
    return plain({ success: true, gateway: await getGatewayView(gymId) })
}

export async function disconnectRazorpay() {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    await removeGateway(gymId)
    await audit(session, 'PAYMENT_GATEWAY_DISCONNECTED', {})
    revalidatePath('/settings'); revalidatePath('/portal/billing')
    return { success: true }
}

/** The gym's own payment QR (PhonePe / Paytm / GPay business QR). */
export async function uploadPaymentQr(dataUrl) {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    if (!adminStorage || !firebaseStorageBucket) return { error: 'Image upload is not configured.' }
    if (!(await hit('payment_qr_upload', gymId, { limit: 20, windowSeconds: 3600 })).ok) return { error: 'Too many uploads. Please wait a few minutes.' }
    const img = parseImageDataUrl(dataUrl, 2 * 1024 * 1024)
    if (img.error) return { error: img.error }
    const ref = adminDb.collection('gym_settings').doc(gymId)
    const before = (await ref.get()).data()?.payment_qr
    try {
        const bucket = adminStorage.bucket()
        const path = `gym-payments/${gymId}/qr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${img.ext}`
        const token = crypto.randomUUID()
        await bucket.file(path).save(img.buffer, { resumable: false, metadata: { contentType: img.mime, metadata: { firebaseStorageDownloadTokens: token, gymId } } })
        const qr = { url: storageDownloadUrl(bucket.name, path, token), path, uploadedAt: new Date().toISOString() }
        await ref.set({ payment_qr: qr, payment_qr_enabled: true, updatedAt: qr.uploadedAt }, { merge: true })
        if (before?.path) await bucket.file(before.path).delete().catch(() => { })
        await audit(session, 'PAYMENT_QR_UPLOADED', {})
        revalidatePath('/portal/billing')
        return { success: true, payment_qr: { url: qr.url } }
    } catch (e) {
        console.error('payment QR upload failed:', e.message)
        return { error: 'The image could not be saved. Please try again.' }
    }
}

export async function removePaymentQr() {
    const { fail, session, gymId } = await owner()
    if (fail) return fail
    const ref = adminDb.collection('gym_settings').doc(gymId)
    const before = (await ref.get()).data()?.payment_qr
    await ref.set({ payment_qr: null, payment_qr_enabled: false, updatedAt: new Date().toISOString() }, { merge: true })
    if (before?.path && adminStorage) await adminStorage.bucket().file(before.path).delete().catch(() => { })
    await audit(session, 'PAYMENT_QR_REMOVED', {})
    revalidatePath('/portal/billing')
    return { success: true }
}
