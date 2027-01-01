// Privacy Mode: which categories each mode hides. Shared by server and client
// (labels only; enforcement is on the server, lib/server/privacy.js).
export const PRIVACY_CATEGORIES = [
  { key: 'finance', label: 'Money', hint: 'Revenue, dues, payments, receipts, the BGM subscription and payment settings' },
  { key: 'growth', label: 'Business analytics', hint: 'Membership growth and members by plan' },
  { key: 'contacts', label: 'Personal details', hint: 'Phone numbers, e-mails, dates of birth, emergency contacts and enquiry details of members, trainers and applicants' },
  { key: 'operations', label: 'Attendance and live traffic', hint: 'Who is in the gym, check-in charts, attendance logs and workout demand' },
]
export const CATEGORY_KEYS = PRIVACY_CATEGORIES.map(c => c.key)

export const DEFAULT_PRIVACY_PREFS = {
  presentation: ['finance', 'growth'],
  strict: ['finance', 'growth', 'contacts'],
  minutes: 60,
}
export const PRIVACY_MINUTES = [15, 30, 60, 120]
export const MODE_LABEL = { normal: 'Normal', presentation: 'Presentation Mode', strict: 'Strict Privacy Mode' }
export const MASK_MONEY = '••••••'
