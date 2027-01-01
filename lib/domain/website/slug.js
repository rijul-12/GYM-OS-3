// Website addresses: /s/<slug>. Lowercase letters, digits and single hyphens.

export const RESERVED_SLUGS = new Set([
  'admin', 'api', 'app', 'auth', 'bgm', 'billing', 'blog', 'checkin', 'checkout', 'dashboard', 'docs', 'help',
  'login', 'logout', 'mail', 'members', 'new', 'owner', 'portal', 'pricing', 'privacy', 'register', 'root',
  'settings', 'signup', 'site', 'sites', 'static', 'status', 'support', 'super-admin', 'superadmin', 'terms',
  'test', 'trainer', 'www', 'gymos', 'best-gym-manager', 'null', 'undefined', 'preview', 'studio',
  'contact', 'shipping', 'refund', 'security',
])

export const SLUG_MIN = 3
export const SLUG_MAX = 40

/** Returns { slug } or { error } with a plain-language reason. */
export function validateSlug(raw) {
  const slug = String(raw || '').trim().toLowerCase()
  if (slug.length < SLUG_MIN) return { error: `Use at least ${SLUG_MIN} characters.` }
  if (slug.length > SLUG_MAX) return { error: `Use at most ${SLUG_MAX} characters.` }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { error: 'Use only lowercase letters, numbers and single hyphens (no spaces).' }
  if (RESERVED_SLUGS.has(slug)) return { error: 'That address is reserved. Please choose another.' }
  return { slug }
}

/** A readable suggestion from a gym name: "Iron House Fitness!" → "iron-house-fitness". */
export function suggestSlug(name) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, SLUG_MAX).replace(/-+$/, '')
  if (validateSlug(base).slug) return base
  const padded = `${base || 'gym'}-gym`.slice(0, SLUG_MAX)
  return validateSlug(padded).slug ? padded : 'my-gym'
}
