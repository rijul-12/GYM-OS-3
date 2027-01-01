'use server'

import { adminDb } from '@/lib/firebase/server'
import { getPrivacy, hides } from '@/lib/server/privacy'
import { getSession, getMemberForSession, getGymContext, gymDisplayName, plain } from '@/lib/server/session'
import { toMoney } from '@/lib/domain/membership'
import { isEnabled } from '@/lib/server/flags'

/** Stable, human-friendly receipt number derived from the payment record. */
function receiptNumber(tx) {
    const day = String(tx.resolved_at || tx.created_at || '').slice(0, 10).replace(/-/g, '')
    return `RCPT-${day || '00000000'}-${String(tx.id).slice(-6).toUpperCase()}`
}

/**
 * A receipt for one confirmed payment. Only the gym's owner, or the member the
 * payment belongs to, can see it. Payments that are not confirmed (pending UPI,
 * rejected, refunded) have no receipt, so a receipt never vouches for money
 * that was not received. Reads only; writes nothing.
 */
export async function getReceipt(txId) {
    const session = await getSession()
    if (!session) return { error: 'signin' }
    if (!adminDb || typeof txId !== 'string' || !txId || txId.length > 200 || txId.includes('/')) return { error: 'notfound' }

    const snap = await adminDb.collection('member_transactions').doc(txId).get()
    if (!snap.exists) return { error: 'notfound' }
    const tx = { id: snap.id, ...snap.data() }

    if (session.role === 'owner') {
        if (tx.gymId !== session.gymId) return { error: 'notfound' }
        if (hides(await getPrivacy(session), 'finance')) return { error: 'private', viewer: 'owner' }
    } else if (session.role === 'member') {
        const member = await getMemberForSession()
        if (!member || tx.memberId !== member.id || tx.gymId !== session.gymId) return { error: 'notfound' }
    } else {
        return { error: 'notfound' }
    }
    if (tx.status !== 'PAID') return { error: 'unconfirmed' }
    if (!(await isEnabled('receipts', tx.gymId))) return { error: 'disabled', viewer: session.role }

    const { gym, settings, tz } = await getGymContext(tx.gymId)
    const currency = String(settings.currency || '₹ INR').split(' ')[0]
    return plain({
        success: true,
        number: receiptNumber(tx),
        paidAt: tx.resolved_at || tx.created_at || null,
        tz,
        amount: toMoney(tx.amount),
        currency,
        method: tx.method || 'Other',
        reference: tx.utr || tx.payment_id || null,
        note: tx.note || null,
        member: { name: tx.memberName || 'Member', id: tx.memberId || null },
        gym: {
            name: gymDisplayName(gym),
            address: settings.address || null,
            phone: settings.phone || null,
            email: settings.email || null,
            gstin: settings.gstin || null,
            logoText: settings.logoText || null,
            color: settings.primaryColor || '#e5484d',
        },
        viewer: session.role,
    })
}
