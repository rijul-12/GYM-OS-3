// Feature flag storage (server only): one document, platform_settings/feature_flags.
// Read through a 30-second in-memory cache, so a change reaches every server
// within about half a minute and flags cost almost no database reads.
import { adminDb } from '@/lib/firebase/server'
import { evaluateFlag, evaluateAll } from '@/lib/feature-flags'

let cache = { at: 0, data: null }
const TTL_MS = 30000

export async function getStoredFlags({ fresh = false } = {}) {
  if (!fresh && cache.data && Date.now() - cache.at < TTL_MS) return cache.data
  let data = {}
  if (adminDb) {
    try {
      const snap = await adminDb.collection('platform_settings').doc('feature_flags').get()
      data = snap.exists ? (snap.data().flags || {}) : {}
    } catch {
      // Database unreachable: keep the last known flags, or the defaults.
      return cache.data || {}
    }
  }
  cache = { at: Date.now(), data }
  return data
}

export function clearFlagCache() { cache = { at: 0, data: null } }

export async function isEnabled(key, gymId) {
  return evaluateFlag(key, await getStoredFlags(), gymId)
}

export async function flagsForGym(gymId) {
  return evaluateAll(await getStoredFlags(), gymId)
}
