import test from 'node:test'
import assert from 'node:assert/strict'
import { visibleMethods, manualMethodAllowed, upiUri, MANUAL_METHODS } from '../../lib/domain/payment-methods.js'
import { seal, open, secretBoxReady } from '../../lib/server/secret-box.js'

const QR = { url: 'https://firebasestorage.googleapis.com/v0/b/x/o/q.png?alt=media&token=t' }

test('members only see payment methods the owner switched on and filled in', () => {
  assert.deepEqual(visibleMethods({}), { online: false, upi: null, qr: null, bank: null, link: null, note: '' })
  const s = {
    upi_enabled: true, upi_id: 'gym@okhdfcbank',
    payment_qr_enabled: true, payment_qr: QR,
    bank_enabled: true, bank_account_number: '123456789012', bank_ifsc: 'HDFC0001234', bank_account_name: 'Iron Gym',
    paylink_enabled: true, paylink_url: 'https://rzp.io/l/irongym',
  }
  const v = visibleMethods(s, { online: true })
  assert.equal(v.online, true)
  assert.equal(v.upi.upiId, 'gym@okhdfcbank')
  assert.equal(v.qr.url, QR.url)
  assert.equal(v.bank.ifsc, 'HDFC0001234')
  assert.equal(v.link.url, 'https://rzp.io/l/irongym')
  // Hidden UPI, half-filled bank details, http links and a QR without an image are not shown.
  const v2 = visibleMethods({ ...s, upi_show_to_members: false, bank_ifsc: 'BAD', paylink_url: 'http://x.com', payment_qr: null })
  assert.equal(v2.upi, null); assert.equal(v2.bank, null); assert.equal(v2.link, null); assert.equal(v2.qr, null)
  // Switched off means hidden even when filled in.
  assert.equal(visibleMethods({ ...s, bank_enabled: false }).bank, null)
})

test('a member can only report a method the gym actually offers', () => {
  const s = { upi_enabled: true, upi_id: 'gym@okaxis' }
  assert.equal(manualMethodAllowed(s, 'UPI'), true)
  assert.equal(manualMethodAllowed(s, 'Bank Transfer'), false)
  assert.equal(manualMethodAllowed(s, 'Razorpay'), false)
  assert.equal(manualMethodAllowed(s, 'Cash'), false)
  assert.ok(!MANUAL_METHODS.includes('Razorpay'))
})

test('UPI links carry the exact amount', () => {
  const u = upiUri({ upiId: 'gym@okaxis', name: 'Iron & Co', amount: 1499.5, note: 'Membership' })
  assert.ok(u.startsWith('upi://pay?'))
  const q = new URLSearchParams(u.slice('upi://pay?'.length))
  assert.equal(q.get('pa'), 'gym@okaxis')
  assert.equal(q.get('pn'), 'Iron & Co')
  assert.equal(q.get('am'), '1499.50')
  assert.equal(q.get('cu'), 'INR')
  assert.equal(new URLSearchParams(upiUri({ upiId: 'a@b', name: 'x', amount: 0 }).split('?')[1]).get('am'), null)
})

test('gym Razorpay secrets are encrypted and tamper-proof', () => {
  const before = process.env.PAYMENT_KEYS_SECRET
  try {
    delete process.env.PAYMENT_KEYS_SECRET
    assert.equal(secretBoxReady(), false)
    assert.throws(() => seal('x'))
    process.env.PAYMENT_KEYS_SECRET = 'k'.repeat(40)
    const sealed = seal('ABCdef123456secret')
    assert.ok(!sealed.includes('ABCdef123456secret'))
    assert.notEqual(seal('ABCdef123456secret'), sealed, 'random IV each time')
    assert.equal(open(sealed), 'ABCdef123456secret')
    const parts = sealed.split(':'); parts[3] = Buffer.from('tampered').toString('base64')
    assert.throws(() => open(parts.join(':')))
    process.env.PAYMENT_KEYS_SECRET = 'z'.repeat(40)
    assert.throws(() => open(sealed), 'wrong key cannot decrypt')
  } finally {
    if (before === undefined) delete process.env.PAYMENT_KEYS_SECRET; else process.env.PAYMENT_KEYS_SECRET = before
  }
})
