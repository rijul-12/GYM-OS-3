import { NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase/server'
import { verifyWebhookSignature, applyMemberPayment, reverseMemberPayment } from '@/lib/server/payments'
import { loadGymCreds, touchWebhook } from '@/lib/server/gym-gateway'
import { notify } from '@/lib/server/notify'

export const dynamic = 'force-dynamic'

// Webhook from a gym's OWN Razorpay account (members paying that gym). Each
// gym sets this URL and its own secret in its Razorpay dashboard. The gym id
// in the path only chooses which secret to check; nothing is trusted until
// the signature matches, and only that gym's member payments are touched.
// Idempotent, like the main webhook.
export async function POST(req, { params }) {
    if (!adminDb) return NextResponse.json({ error: 'Database not configured' }, { status: 500 })
    const { gymId } = await params
    if (!/^[A-Za-z0-9_-]{3,60}$/.test(String(gymId || ''))) return NextResponse.json({ error: 'Unknown gym' }, { status: 404 })
    const gw = await loadGymCreds(gymId, { forNewPayments: false })
    if (!gw?.webhookSecret) return NextResponse.json({ error: 'Webhook not configured for this gym' }, { status: 404 })

    const rawBody = await req.text()
    if (!verifyWebhookSignature(rawBody, req.headers.get('x-razorpay-signature'), gw.webhookSecret)) {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
    }
    let event
    try { event = JSON.parse(rawBody) } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }) }
    await touchWebhook(gymId)

    try {
        const payment = event?.payload?.payment?.entity
        if (event.event === 'payment.captured' || event.event === 'order.paid') {
            if (payment?.order_id && payment.status === 'captured') await captured(gymId, payment)
        } else if (event.event === 'payment.failed') {
            if (payment?.order_id) await failed(gymId, payment)
        } else if (event.event === 'refund.processed' || event.event === 'payment.refunded') {
            const paymentId = event?.payload?.refund?.entity?.payment_id || payment?.id
            if (paymentId) await refunded(gymId, paymentId, payment?.order_id || null)
        }
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Gym Razorpay webhook error:', error.message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

async function memberTx(gymId, orderId) {
    const ref = adminDb.collection('member_transactions').doc(String(orderId))
    const snap = await ref.get()
    if (!snap.exists || snap.data().gymId !== gymId || snap.data().gateway !== 'gym') return null
    return { ref, tx: snap.data() }
}

async function captured(gymId, payment) {
    const found = await memberTx(gymId, payment.order_id)
    if (!found) return
    const { ref, tx } = found
    if (Number(payment.amount) !== Number(tx.amountInPaise)) { console.error(`Gym webhook: amount mismatch for ${payment.order_id}`); return }
    const res = await applyMemberPayment({ txRef: ref, gymId, memberId: tx.memberId, amount: tx.amount, method: 'Razorpay', extra: { payment_id: payment.id, source: 'webhook' } })
    if (!res.alreadyProcessed) await notify({ gymId, targetRole: 'owner', title: 'Payment received', message: `${tx.memberName || 'A member'} paid ₹${tx.amount} online.`, url: '/dashboard/payments' })
}

async function failed(gymId, payment) {
    const found = await memberTx(gymId, payment.order_id)
    if (found && found.tx.status === 'CREATED') {
        await found.ref.update({ status: 'FAILED', failure_reason: String(payment.error_description || '').slice(0, 200), resolved_at: new Date().toISOString() })
    }
}

async function refunded(gymId, paymentId, orderId) {
    let found = orderId ? await memberTx(gymId, orderId) : null
    if (!found) {
        const q = await adminDb.collection('member_transactions').where('payment_id', '==', paymentId).limit(1).get()
        if (!q.empty && q.docs[0].data().gymId === gymId && q.docs[0].data().gateway === 'gym') found = { ref: q.docs[0].ref, tx: q.docs[0].data() }
    }
    if (!found) return
    const res = await reverseMemberPayment({ txRef: found.ref, reason: 'razorpay_refund' })
    if (!res.alreadyProcessed && !res.notFound) await notify({ gymId, targetRole: 'owner', title: 'Payment refunded', message: `₹${found.tx.amount} paid by ${found.tx.memberName || 'a member'} was refunded.`, url: '/dashboard/payments' })
}
