// Error grouping and scrubbing (pure; used by the server error tracker and tests).

// Small dependency-free hash (two FNV-1a variants → 20 hex characters); only used to group errors.
function hash20(str) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
    b = (b ^ (b >>> 15)) >>> 0
  }
  const c2 = Math.imul(a ^ (b >>> 7), 0x27d4eb2d) >>> 0
  return (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0') + c2.toString(16).padStart(8, '0')).slice(0, 20)
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const LONG_DIGITS = /\d{6,}/g          // phone numbers, payment references
const TOKENISH = /\b[A-Za-z0-9_-]{24,}\b/g // ids, tokens

/** Removes personal data and secrets-looking strings from an error message or stack. */
export function scrub(text, max = 2000) {
  return String(text || '')
    .replace(EMAIL, '<email>')
    .replace(TOKENISH, '<id>')
    .replace(LONG_DIGITS, '<num>')
    .slice(0, max)
}

/** Same error → same group: message with numbers/ids masked, plus the first app stack frame. */
export function fingerprint({ source = 'client', message = '', stack = '' }) {
  const msg = scrub(message, 300).replace(/\d+/g, 'N').replace(/(["'`]).*?\1/g, '$1…$1')
  const frame = String(stack || '').split('\n').map(l => l.trim()).find(l => /^at |@/.test(l) && !/node_modules|node:internal/.test(l)) || ''
  const frameKey = frame.replace(/:\d+(:\d+)?\)?$/, '').replace(/\?[^\s)]*/, '').replace(/[a-f0-9]{8,}/g, 'H')
  return hash20(`${source}|${msg}|${frameKey}`)
}

/** Noise that is not a bug in BGM (browser extensions, benign browser warnings). */
export function isNoise({ message = '', stack = '' }) {
  const s = `${message}\n${stack}`
  return /ResizeObserver loop|chrome-extension:|moz-extension:|safari-extension:|Script error\.?$|NEXT_REDIRECT|NEXT_NOT_FOUND/.test(s)
}
