// Feature flags (pure; shared by server and tests). Each flag is a switch the
// Super Admin can turn on or off for every gym, or for a chosen list of gyms
// only, without a new release. A flag never decides who may see data: access
// rules are enforced separately on the server whatever a flag says.

export const FLAGS = {
  receipts: {
    label: 'Payment receipts',
    description: 'Receipt buttons on confirmed payments, and the printable receipt page.',
    default: true,
  },
  whatsapp_reminders: {
    label: 'WhatsApp reminders',
    description: 'WhatsApp buttons on the Members page for dues and expiring memberships.',
    default: true,
  },
  bgm_progress: {
    label: 'BGM Progress',
    description: "Members' personal workout log, personal bests and progress charts in the member portal.",
    default: true,
  },
  website_studio: {
    label: 'Website Studio',
    description: 'Owners build and publish their gym website, and receive enquiries from it.',
    default: true,
  },
}

export const MODES = ['on', 'off', 'some'] // some = only the listed gyms

/** Normalises one stored flag setting. Unknown or broken values fall back to the flag's default. */
export function normalizeFlag(key, stored) {
  const def = FLAGS[key]?.default !== false ? 'on' : 'off'
  const mode = MODES.includes(stored?.mode) ? stored.mode : def
  const gyms = Array.isArray(stored?.gyms) ? [...new Set(stored.gyms.map(g => String(g).trim().toUpperCase()).filter(Boolean))].slice(0, 500) : []
  return { mode, gyms }
}

/** Whether `key` is on for `gymId`, given the stored settings document. */
export function evaluateFlag(key, stored, gymId) {
  if (!FLAGS[key]) return false
  const { mode, gyms } = normalizeFlag(key, stored?.[key])
  if (mode === 'on') return true
  if (mode === 'off') return false
  return !!gymId && gyms.includes(String(gymId).toUpperCase())
}

export function evaluateAll(stored, gymId) {
  return Object.fromEntries(Object.keys(FLAGS).map(k => [k, evaluateFlag(k, stored, gymId)]))
}
