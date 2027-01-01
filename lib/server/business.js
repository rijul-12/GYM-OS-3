// BGM's own business details (the seller Razorpay and customers see), entered
// by the Super Admin and shown on the Contact page and the policy pages.
import { adminDb } from '@/lib/firebase/server'

export const BUSINESS_PATHS = ['/contact', '/privacy', '/terms', '/refund', '/shipping', '/security']

export async function getBusinessDetails() {
    let d = {}
    try { if (adminDb) d = (await adminDb.collection('platform_settings').doc('business').get()).data() || {} } catch { /* shown as not set */ }
    const b = { legalName: d.legalName || '', address: d.address || '', phone: d.phone || '', email: d.email || process.env.SUPPORT_EMAIL || '', gstin: d.gstin || '', hours: d.hours || '' }
    return { ...b, complete: !!(b.legalName && b.address && b.phone && b.email) }
}
