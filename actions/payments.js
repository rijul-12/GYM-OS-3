'use server'

import { revalidatePath } from 'next/cache'
import { getPrivacy, hides } from '@/lib/server/privacy'
import { adminDb } from '@/lib/firebase/server'
import { authorize, getMemberForSession, getGymContext, audit, UNAUTHORIZED, NO_DB } from '@/lib/server/session'
import { computeMonthlyCost } from '@/lib/server/pricing'
import { computeSubscriptionStatus, applyGymSubscriptionPayment } from '@/lib/server/subscription'
import { loadBgmCreds, verifyCheckoutSignature, confirmCapturedPayment, applyMemberPayment } from '@/lib/server/payments'
import { getMemberLimit } from '@/lib/plan-limits'
import { getOutstanding, toMoney } from '@/lib/domain/membership'
import { notify } from '@/lib/server/notify'
import { hit } from '@/lib/server/rate-limit'
import { loadGymCreds } from '@/lib/server/gym-gateway'
import { visibleMethods, manualMethodAllowed, MANUAL_METHODS } from '@/lib/domain/payment-methods'

const PLAN_MAP = {
    'starter-monthly': 1999,
    'starter-annual': 17999,
    'pro-monthly': 3999,
    'pro-annual': 35999,
    'elite-monthly': 5999,
    'elite-annual': 53999,
}

function notConfigured() {
    return { error: 'Online payment to BGM is not set up yet. Contact support to renew.' }
}

// ====================================================================
// FLOW 1 — GYM PAYS BGM (owner subscription)
// Collections: payment_logs (orders) → transactions (captured payments)
// ====================================================================

export async function createRazorpayOrder(planId) {
    const session = await authorize('owner')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB
    const bgm = await loadBgmCreds()
    if (!bgm) return notConfigured()

    const gymId = session.gymId
    const sub = await computeSubscriptionStatus(gymId)
    if (!sub) return { error: 'Subscription record not found.' }

    let baseAmount = 0
    if (planId === 'usage-v1') {
        const costData = await computeMonthlyCost(gymId)
        baseAmount = costData.totalCost
    } else {
        baseAmount = PLAN_MAP[planId]
        if (!baseAmount) return { error: 'Invalid plan selected.' }
        const targetLimit = getMemberLimit(planId)
        if (targetLimit < sub.activeMembers) {
            return { error: `This plan allows ${targetLimit} members but you have ${sub.activeMembers}. Choose a larger plan.` }
        }
    }

    // The one-time registration fee is decided on the server, never by the browser.
    const includesRegistrationFee = !sub.registrationFeePaid
    if (includesRegistrationFee) {
        const pricing = await computeMonthlyCost(gymId)
        baseAmount += pricing.registrationFee
    }

    const amountInPaise = Math.round(baseAmount * 100)
    try {
        const order = await bgm.client.orders.create({
            amount: amountInPaise,
            currency: 'INR',
            receipt: `sub_${gymId}_${Date.now()}`.slice(0, 40),
            notes: { flow: 'gym_subscription', gymId, plan: planId },
        })
        await adminDb.collection('payment_logs').doc(order.id).set({
            order_id: order.id, gymId, plan: planId, amount: baseAmount, amountInPaise,
            includesRegistrationFee, currency: 'INR', status: 'pending', gatewayKeyId: bgm.keyId,
            createdBy: session.uid, created_at: new Date().toISOString(),
        })
        return { orderId: order.id, amountInPaise, currency: 'INR', includesRegistrationFee, keyId: bgm.keyId }
    } catch (e) {
        console.error('Razorpay order creation failed:', e?.error?.description || e.message)
        return { error: 'Payment gateway communication failed. Please try again.' }
    }
}

export async function verifyPaymentSignature(order_id, payment_id, signature) {
    const session = await authorize('owner')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB
    const bgm = await loadBgmCreds()
    if (!bgm) return notConfigured()

    const logRef = adminDb.collection('payment_logs').doc(String(order_id))
    let logSnap = await logRef.get()
    if (!logSnap.exists) {
        const q = await adminDb.collection('payment_logs').where('order_id', '==', order_id).limit(1).get()
        logSnap = q.empty ? null : q.docs[0]
    }
    if (!logSnap) return { error: 'Unknown payment order.' }
    const log = logSnap.data()
    if (log.gymId !== session.gymId) return UNAUTHORIZED
    // Checked with the account the order was made on.
    if (log.gatewayKeyId && log.gatewayKeyId !== bgm.keyId) return { error: 'BGM changed its payment settings. If money was deducted, contact support with your payment ID.' }
    if (!verifyCheckoutSignature(order_id, payment_id, signature, bgm.keySecret)) return { error: 'Invalid payment signature.' }

    const expectedPaise = log.amountInPaise || Math.round(toMoney(log.amount) * 100)
    const confirmed = await confirmCapturedPayment({ orderId: order_id, paymentId: payment_id, expectedPaise, client: bgm.client })
    if (!confirmed.ok) return { error: confirmed.error, pending: !!confirmed.pending }

    await applyGymSubscriptionPayment({
        gymId: log.gymId, plan: log.plan, orderId: order_id, paymentId: payment_id,
        amount: log.amount, includesRegistrationFee: !!log.includesRegistrationFee, source: 'checkout',
    })
    await logSnap.ref.update({ status: 'captured', payment_id, captured_at: new Date().toISOString() })
    await audit(session, 'GYM_SUBSCRIPTION_PAID', { plan: log.plan, amount: log.amount, paymentId: payment_id })
    revalidatePath('/dashboard/subscription')
    return { success: true }
}

// ====================================================================
// FLOW 2 — MEMBER PAYS THEIR GYM
// Collection: member_transactions (single ledger for Cash/UPI/Razorpay)
// ====================================================================

/**
 * Online payments started with the gym's own Razorpay that never came back
 * (closed tab, lost signal) are checked again when the member opens Payments,
 * so a real payment is not left "open" when the gym has no webhook set up.
 */
async function reconcileOpenGymOrders(gymId, memberId, gw) {
    const since = new Date(Date.now() - 3 * 86400000).toISOString()
    const snap = await adminDb.collection('member_transactions').where('memberId', '==', memberId).where('status', '==', 'CREATED').limit(10).get()
    const open = snap.docs.filter(d => d.data().gymId === gymId && d.data().gateway === 'gym' && String(d.data().created_at || '') >= since).slice(0, 3)
    for (const d of open) {
        const tx = d.data()
        try {
            const list = await gw.client.orders.fetchPayments(d.id)
            const captured = (list?.items || []).find(p => p.status === 'captured' && Number(p.amount) === Number(tx.amountInPaise))
            if (captured) await applyMemberPayment({ txRef: d.ref, gymId, memberId, amount: tx.amount, method: 'Razorpay', extra: { payment_id: captured.id, source: 'reconcile' } })
        } catch { /* Razorpay unreachable: try again next time */ }
    }
}

/** Payment options the signed-in member is allowed to see for their gym. */
export async function getMemberPaymentContext() {
    const session = await authorize('member')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB
    const member = await getMemberForSession()
    if (!member) return { error: 'Member profile not found.' }
    const [{ settings }, gw] = await Promise.all([getGymContext(session.gymId), loadGymCreds(session.gymId)])
    if (gw) await reconcileOpenGymOrders(session.gymId, member.id, gw)
    const fresh = gw ? await getMemberForSession() : member

    const methods = visibleMethods(settings, { online: !!gw })
    const historySnap = await adminDb.collection('member_transactions').where('memberId', '==', member.id).get()
    const history = historySnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(tx => tx.gymId === session.gymId && tx.status !== 'CREATED')
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 50)
        .map(tx => ({ id: tx.id, amount: toMoney(tx.amount), method: tx.method, status: tx.status, created_at: tx.created_at || null, resolved_at: tx.resolved_at || null }))

    return {
        success: true,
        memberId: member.id,
        name: fresh.data.name || '',
        email: fresh.data.email || '',
        phone: fresh.data.phone || '',
        outstanding: getOutstanding(fresh.data),
        pendingVerification: history.some(h => h.status === 'PENDING_VERIFICATION'),
        methods,
        // Kept for older screens: the same information as `methods`.
        upi: methods.upi ? { enabled: true, upiId: methods.upi.upiId } : { enabled: false, upiId: null },
        razorpay: { enabled: methods.online },
        history,
    }
}

export async function createMemberPaymentOrder() {
    const session = await authorize('member')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB

    const member = await getMemberForSession()
    if (!member) return { error: 'Member profile not found.' }
    const gw = await loadGymCreds(session.gymId)
    if (!gw) return { error: 'Your gym has not set up online payments.' }

    // The amount is always the server-side outstanding balance.
    const amount = getOutstanding(member.data)
    if (!(amount > 0)) return { error: 'You have no outstanding balance.' }
    const limited = await hit('member_order', member.id, { limit: 10, windowSeconds: 3600 })
    if (!limited.ok) return { error: 'Too many attempts. Please wait a few minutes.' }

    const amountInPaise = Math.round(amount * 100)
    try {
        const order = await gw.client.orders.create({
            amount: amountInPaise,
            currency: 'INR',
            receipt: `mem_${member.id}_${Date.now()}`.slice(0, 40),
            notes: { flow: 'member_payment', gymId: session.gymId, memberId: member.id },
        })
        await adminDb.collection('member_transactions').doc(order.id).set({
            order_id: order.id, gymId: session.gymId, memberId: member.id, memberName: member.data.name || 'Member',
            amount, amountInPaise, currency: 'INR', method: 'Razorpay', status: 'CREATED', type: 'membership',
            gateway: 'gym', gatewayKeyId: gw.keyId, created_at: new Date().toISOString(),
        })
        return { orderId: order.id, amountInPaise, currency: 'INR', keyId: gw.keyId }
    } catch (e) {
        console.error('Member Razorpay order failed:', e?.error?.description || e.message)
        return { error: 'Your gym\'s payment gateway did not respond. Please try again, or use another way to pay.' }
    }
}

export async function verifyMemberPaymentSignature(order_id, payment_id, signature) {
    const session = await authorize('member')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB

    const member = await getMemberForSession()
    if (!member) return { error: 'Member profile not found.' }

    const txRef = adminDb.collection('member_transactions').doc(String(order_id))
    const txSnap = await txRef.get()
    if (!txSnap.exists) return { error: 'Unknown payment order.' }
    const tx = txSnap.data()
    if (tx.gymId !== session.gymId || tx.memberId !== member.id) return UNAUTHORIZED
    if (tx.status === 'PAID') return { success: true }

    // Orders made with the gym's own Razorpay are checked with the gym's keys;
    // older orders made with BGM's account are checked with BGM's.
    let secret, client
    if (tx.gateway === 'gym') {
        const gw = await loadGymCreds(tx.gymId, { forNewPayments: false })
        if (!gw || gw.keyId !== tx.gatewayKeyId) return { error: 'Your gym changed its payment settings. If money was deducted, show your payment to the gym.' }
        secret = gw.keySecret; client = gw.client
    } else {
        const bgm = await loadBgmCreds()
        if (!bgm) return notConfigured()
        secret = bgm.keySecret; client = bgm.client
    }
    if (!verifyCheckoutSignature(order_id, payment_id, signature, secret)) return { error: 'Invalid payment signature.' }

    const confirmed = await confirmCapturedPayment({ orderId: order_id, paymentId: payment_id, expectedPaise: tx.amountInPaise, client })
    if (!confirmed.ok) return { error: confirmed.error, pending: !!confirmed.pending }

    const res = await applyMemberPayment({ txRef, gymId: tx.gymId, memberId: tx.memberId, amount: tx.amount, method: 'Razorpay', extra: { payment_id, source: 'checkout' } })
    if (!res.alreadyProcessed) await notify({ gymId: tx.gymId, targetRole: 'owner', title: 'Payment received', message: `${tx.memberName} paid ₹${tx.amount} online.`, url: '/dashboard/payments' })
    revalidatePath('/portal/billing')
    return { success: true }
}

/**
 * A member reports that they paid the gym by UPI, QR code, bank transfer or
 * the gym's payment link. This is only a claim: the entry stays
 * PENDING_VERIFICATION and the member's dues are untouched until the owner
 * confirms the money arrived.
 */
export async function submitManualPayment(method, reference) {
    const session = await authorize('member')
    if (!session) return UNAUTHORIZED
    if (!adminDb) return NO_DB
    if (!MANUAL_METHODS.includes(method)) return { error: 'Choose how you paid.' }

    const member = await getMemberForSession()
    if (!member) return { error: 'Member profile not found.' }
    const { settings } = await getGymContext(session.gymId)
    if (!manualMethodAllowed(settings, method)) return { error: 'Your gym does not accept this payment method.' }

    const amount = getOutstanding(member.data)
    if (!(amount > 0)) return { error: 'You have no outstanding balance.' }

    const utr = String(reference || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30)

    // One open claim per member: repeated taps must not create duplicates.
    const result = await adminDb.runTransaction(async (t) => {
        const open = await t.get(adminDb.collection('member_transactions')
            .where('memberId', '==', member.id).where('status', '==', 'PENDING_VERIFICATION').limit(1))
        if (!open.empty) return { duplicate: true }
        const ref = adminDb.collection('member_transactions').doc()
        t.set(ref, {
            gymId: session.gymId, memberId: member.id, memberName: member.data.name || 'Member',
            amount, method, status: 'PENDING_VERIFICATION', type: 'membership',
            utr: utr || null, created_at: new Date().toISOString(),
        })
        return { duplicate: false }
    })
    if (result.duplicate) return { error: 'You already have a payment waiting for verification by your gym.' }

    await notify({ gymId: session.gymId, targetRole: 'owner', title: method === 'UPI' ? 'UPI payment to verify' : 'Payment to verify', message: `${member.data.name || 'A member'} reported a ${method} payment of ₹${amount}.`, url: '/dashboard/payments' })
    revalidatePath('/portal/billing')
    return { success: true }
}

/** Kept for compatibility: a UPI report. */
export async function submitDirectUpiPayment(reference) {
    return submitManualPayment('UPI', reference)
}

/** Owner: the gym's own payments to BGM. */
export async function getGymBillingHistory() {
    const session = await authorize('owner')
    if (!session || !adminDb) return []
    if (hides(await getPrivacy(session), 'finance')) return []
    const snap = await adminDb.collection('transactions').where('gymId', '==', session.gymId).get()
    return snap.docs.map(d => {
        const t = d.data()
        return { id: d.id, plan: t.plan || '', amount: toMoney(t.amount), status: t.status || '', date: t.verified_at || null }
    }).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 50)
}
