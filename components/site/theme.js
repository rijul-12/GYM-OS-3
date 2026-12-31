// Turns a site's branding into CSS variables for its template (pure).

function rgb(hex) {
  const h = String(hex || '#000000').replace('#', '')
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0)
}
function luminance(hex) {
  const [r, g, b] = rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** White or near-black text, whichever reads better on `bg`. */
export function onColor(bg) { return contrast(bg, '#ffffff') >= contrast(bg, '#111111') ? '#ffffff' : '#111111' }
export function alpha(hex, a) { const [r, g, b] = rgb(hex); return `rgba(${r}, ${g}, ${b}, ${a})` }

// Each template's own surfaces; brand colours come from the owner.
const SURFACES = {
  premium: { dark: { bg: '#0a0a0c', surface: '#141418', text: '#f5f5f4', muted: '#a8a29e', border: 'rgba(255,255,255,0.10)' }, light: { bg: '#fafaf9', surface: '#ffffff', text: '#1c1917', muted: '#57534e', border: 'rgba(0,0,0,0.10)' } },
  club: { dark: { bg: '#0b1120', surface: '#111a2e', text: '#f1f5f9', muted: '#94a3b8', border: 'rgba(148,163,184,0.18)' }, light: { bg: '#ffffff', surface: '#f4f7fb', text: '#0f172a', muted: '#475569', border: '#e2e8f0' } },
  strength: { dark: { bg: '#0b0b0b', surface: '#161616', text: '#fafafa', muted: '#a3a3a3', border: '#262626' }, light: { bg: '#f5f5f4', surface: '#ffffff', text: '#0a0a0a', muted: '#525252', border: '#d4d4d4' } },
  wellness: { dark: { bg: '#1a1814', surface: '#24211c', text: '#f3efe7', muted: '#b8ad9c', border: 'rgba(243,239,231,0.14)' }, light: { bg: '#faf7f2', surface: '#f2ece2', text: '#2b2620', muted: '#6b6156', border: '#e4dccf' } },
  studio: { dark: { bg: '#0e0b16', surface: '#1a1528', text: '#faf9ff', muted: '#a9a3c4', border: 'rgba(255,255,255,0.12)' }, light: { bg: '#fbfaff', surface: '#ffffff', text: '#16122a', muted: '#5b5675', border: '#e7e4f3' } },
}
const HEAD = { modern: 'var(--site-font-body), system-ui, sans-serif', bold: 'var(--site-font-bold), Impact, sans-serif', elegant: 'var(--site-font-elegant), Georgia, serif', athletic: 'var(--site-font-athletic), "Arial Narrow", sans-serif' }
const BTN = { pill: '999px', rounded: '12px', square: '2px' }

export function siteStyle(site) {
  const b = site.branding
  const s = (SURFACES[site.templateId] || SURFACES.premium)[b.theme === 'light' ? 'light' : 'dark']
  // A brand colour too close to the background is nudged for readable buttons and links.
  const primary = b.primary, accent = b.accent
  const link = contrast(primary, s.bg) >= 3 ? primary : (b.theme === 'light' ? '#111111' : '#ffffff')
  return {
    '--s-bg': s.bg, '--s-surface': s.surface, '--s-text': s.text, '--s-muted': s.muted, '--s-border': s.border,
    '--s-primary': primary, '--s-on-primary': onColor(primary), '--s-accent': accent, '--s-on-accent': onColor(accent),
    '--s-link': link, '--s-primary-soft': alpha(primary, b.theme === 'light' ? 0.10 : 0.16), '--s-accent-soft': alpha(accent, b.theme === 'light' ? 0.12 : 0.18),
    '--s-head': HEAD[b.font] || HEAD.modern, '--s-btn-radius': BTN[b.buttons] || BTN.rounded,
    colorScheme: b.theme === 'light' ? 'light' : 'dark',
  }
}
