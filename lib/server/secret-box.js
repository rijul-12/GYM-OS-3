// Encrypts secrets that BGM must store (a gym's Razorpay key secret) with
// AES-256-GCM. The key comes from PAYMENT_KEYS_SECRET, which lives only in
// the hosting environment, never in the database or the code.
import crypto from 'crypto'

export function secretBoxReady() {
    return String(process.env.PAYMENT_KEYS_SECRET || '').length >= 32
}

function key() {
    if (!secretBoxReady()) throw new Error('PAYMENT_KEYS_SECRET is not set (needs 32+ characters)')
    return crypto.createHash('sha256').update(String(process.env.PAYMENT_KEYS_SECRET)).digest()
}

export function seal(plain) {
    const iv = crypto.randomBytes(12)
    const c = crypto.createCipheriv('aes-256-gcm', key(), iv)
    const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()])
    return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`
}

export function open(sealed) {
    const [v, iv, tag, enc] = String(sealed || '').split(':')
    if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Unreadable secret')
    const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
    d.setAuthTag(Buffer.from(tag, 'base64'))
    return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8')
}
