// One-tap WhatsApp reminders. Builds a wa.me "click to chat" link with the
// message already written; the owner sends it from their own WhatsApp.
// Free: no WhatsApp Business account, nothing is sent automatically.

/** Digits-only international number for wa.me, or null when unusable. Bare 10-digit numbers are taken as Indian (+91). */
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 10) d = '91' + d
  return d.length >= 11 && d.length <= 15 ? d : null
}

export function waLink(phone, text) {
  const n = waNumber(phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}

const dayDiff = (fromKey, toKey) => Math.round((Date.parse(toKey + 'T00:00:00Z') - Date.parse(fromKey + 'T00:00:00Z')) / 86400000)
const niceDate = (key) => new Date(key + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * The reminder a member needs right now, if any:
 *   dues      — money outstanding
 *   expiring  — membership ends within 7 days
 *   expired   — membership ended in the last 30 days
 * Returns { kind, label, text } or null. Dues take priority.
 */
export function memberReminder(m, { gymName = 'your gym', symbol = '₹', todayKey, link = '' } = {}) {
  if (!m) return null
  const first = String(m.name || '').trim().split(/\s+/)[0] || 'there'
  const gym = gymName || 'your gym'
  const pay = link ? ` You can pay at the front desk or in the app: ${link}` : ' You can pay at the front desk.'
  if (Number(m.outstandingAmount) > 0) {
    const amt = `${symbol}${Number(m.outstandingAmount).toLocaleString('en-IN')}`
    return { kind: 'dues', label: `${amt} due`, text: `Hi ${first}, a friendly reminder from ${gym}: ${amt} is due on your membership.${pay} Thank you!` }
  }
  const today = todayKey || new Date().toLocaleDateString('en-CA')
  if (!m.expiryDate || !/^\d{4}-\d{2}-\d{2}/.test(m.expiryDate)) return null
  const exp = String(m.expiryDate).slice(0, 10)
  const left = dayDiff(today, exp)
  const plan = m.plan ? `${m.plan} membership` : 'membership'
  if (left >= 0 && left <= 7) {
    const when = left === 0 ? 'today' : left === 1 ? 'tomorrow' : `on ${niceDate(exp)}`
    return { kind: 'expiring', label: left === 0 ? 'ends today' : `ends in ${left} day${left === 1 ? '' : 's'}`, text: `Hi ${first}, your ${plan} at ${gym} ends ${when}. Renew at the front desk to keep training without a break. See you at the gym!` }
  }
  if (left < 0 && left >= -30) {
    return { kind: 'expired', label: 'expired', text: `Hi ${first}, your ${plan} at ${gym} ended on ${niceDate(exp)}. We'd love to have you back. Renew at the front desk whenever you're ready!` }
  }
  return null
}
