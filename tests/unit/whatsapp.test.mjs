import test from 'node:test'
import assert from 'node:assert/strict'
import { waNumber, waLink, memberReminder } from '../../lib/whatsapp.js'

test('waNumber normalises Indian and international numbers', () => {
  assert.equal(waNumber('+91 98765 43210'), '919876543210')
  assert.equal(waNumber('9876543210'), '919876543210')
  assert.equal(waNumber('09876543210'), '919876543210')
  assert.equal(waNumber('0044 7700 900123'), '447700900123')
  assert.equal(waNumber('12345'), null)
  assert.equal(waNumber(''), null)
})

test('waLink encodes the message', () => {
  assert.equal(waLink('9876543210', 'Hi & bye'), 'https://wa.me/919876543210?text=Hi%20%26%20bye')
  assert.equal(waLink('', 'x'), null)
})

test('memberReminder picks dues, then expiring, then expired', () => {
  const base = { name: 'Rahul Sharma', plan: 'Gold', outstandingAmount: 0 }
  const o = { gymName: 'Iron Temple', todayKey: '2026-12-29' }
  const dues = memberReminder({ ...base, outstandingAmount: 1500, expiryDate: '2027-06-01' }, o)
  assert.equal(dues.kind, 'dues'); assert.match(dues.text, /Hi Rahul/); assert.match(dues.text, /₹1,500 is due/)
  const soon = memberReminder({ ...base, expiryDate: '2027-01-02' }, o)
  assert.equal(soon.kind, 'expiring'); assert.equal(soon.label, 'ends in 4 days'); assert.match(soon.text, /Gold membership at Iron Temple ends on 2 Jan/)
  assert.equal(memberReminder({ ...base, expiryDate: '2026-12-29' }, o).label, 'ends today')
  assert.equal(memberReminder({ ...base, expiryDate: '2026-12-20' }, o).kind, 'expired')
  assert.equal(memberReminder({ ...base, expiryDate: '2026-10-01' }, o), null)
  assert.equal(memberReminder({ ...base, expiryDate: '2027-03-01' }, o), null)
  assert.equal(memberReminder({ ...base }, o), null)
})
