// Which ways to pay a member is shown, from the owner's settings (pure).
// Only manual methods can be "reported" by a member; every report stays
// PENDING_VERIFICATION until the owner confirms the money arrived.

export const MANUAL_METHODS = ['UPI', 'Bank Transfer', 'QR code', 'Payment link']

export const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const ACCOUNT_NUMBER = /^[0-9]{6,20}$/

const upiVisible = (s) => !!s.upi_enabled && s.upi_show_to_members !== false && !!s.upi_id
const qrVisible = (s) => !!s.payment_qr_enabled && !!s.payment_qr?.url
const bankVisible = (s) => !!s.bank_enabled && ACCOUNT_NUMBER.test(String(s.bank_account_number || '')) && IFSC.test(String(s.bank_ifsc || ''))
const linkVisible = (s) => !!s.paylink_enabled && /^https:\/\/\S+$/.test(String(s.paylink_url || ''))

export function visibleMethods(settings = {}, { online = false } = {}) {
    const s = settings || {}
    return {
        online: !!online,
        upi: upiVisible(s) ? { upiId: s.upi_id } : null,
        qr: qrVisible(s) ? { url: s.payment_qr.url } : null,
        bank: bankVisible(s) ? { accountName: s.bank_account_name || '', accountNumber: s.bank_account_number, ifsc: s.bank_ifsc, bankName: s.bank_name || '' } : null,
        link: linkVisible(s) ? { url: s.paylink_url } : null,
        note: String(s.payment_note || '').slice(0, 300),
    }
}

export function manualMethodAllowed(settings = {}, method) {
    const s = settings || {}
    switch (method) {
        case 'UPI': return upiVisible(s)
        case 'QR code': return qrVisible(s)
        case 'Bank Transfer': return bankVisible(s)
        case 'Payment link': return linkVisible(s)
        default: return false
    }
}

/** A standard UPI payment link; the amount is prefilled and cannot be "saved" as paid. */
export function upiUri({ upiId, name, amount, note }) {
    const q = new URLSearchParams({ pa: upiId, pn: String(name || '').slice(0, 50), cu: 'INR' })
    if (amount > 0) q.set('am', (Math.round(amount * 100) / 100).toFixed(2))
    if (note) q.set('tn', String(note).slice(0, 60))
    return `upi://pay?${q.toString()}`
}
