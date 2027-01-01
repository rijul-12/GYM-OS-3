'use server'
// Owner Privacy Mode: switch modes, exit (with the Privacy PIN if one is set)
// and save preferences. The mode is a display restriction only.
import { cookies } from 'next/headers'
import { adminDb } from '@/lib/firebase/server'
import { authorize, UNAUTHORIZED, NO_DB, audit, plain } from '@/lib/server/session'
import { hit } from '@/lib/server/rate-limit'
import { PRIVACY_COOKIE, getPrivacy, encodePrivacy, decodePrivacy, loadPrefs, cleanPrefs, hashPin, checkPin } from '@/lib/server/privacy'

async function owner() {
    const session = await authorize('owner')
    if (!session) return { fail: UNAUTHORIZED }
    if (!adminDb) return { fail: NO_DB }
    return { session }
}

const view = (state, prefs) => plain({ ...state, prefs: { presentation: prefs.presentation, strict: prefs.strict, minutes: prefs.minutes, pinSet: prefs.pinSet } })

export async function getPrivacyState() {
    const { fail, session } = await owner()
    if (fail) return fail
    return view(await getPrivacy(session), await loadPrefs(session.uid))
}

export async function startPrivacyMode(mode) {
    const { fail, session } = await owner()
    if (fail) return fail
    if (!['presentation', 'strict'].includes(mode)) return { error: 'Choose Presentation or Strict mode.' }
    const current = await getPrivacy(session)
    const prefs = await loadPrefs(session.uid)
    // Inside a privacy mode you may only hide more, never less.
    const hide = [...new Set([...(prefs[mode] || []), ...(current.active ? current.hide : [])])]
    const minutes = prefs.minutes
    const expires = Date.now() + minutes * 60000
    const token = encodePrivacy({ u: session.uid, g: session.gymId, m: mode, h: hide, x: expires })
    if (!token) return { error: 'Privacy Mode is not available: BGM is missing its security setting.' }
    ;(await cookies()).set(PRIVACY_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: minutes * 60 })
    await audit(session, 'PRIVACY_MODE_STARTED', { mode, hide, minutes })
    return view(decodePrivacy(token, session), prefs)
}

export async function exitPrivacyMode(pin) {
    const { fail, session } = await owner()
    if (fail) return fail
    const current = await getPrivacy(session)
    const prefs = await loadPrefs(session.uid)
    if (current.active && prefs._pin) {
        if (!(await hit('privacy_pin', session.uid, { limit: 5, windowSeconds: 900 })).ok) return { error: 'Too many wrong PINs. Wait 15 minutes, or sign out and sign in again.' }
        if (!/^[0-9]{4,6}$/.test(String(pin || '')) || !checkPin(String(pin), prefs._pin)) return { error: 'Wrong PIN.', field: 'pin' }
    }
    ;(await cookies()).delete(PRIVACY_COOKIE)
    if (current.active) await audit(session, 'PRIVACY_MODE_ENDED', { mode: current.mode })
    return view({ mode: 'normal', active: false, hide: [], until: null }, prefs)
}

async function normalOnly(session) {
    return (await getPrivacy(session)).active ? { error: 'Exit Privacy Mode first to change these settings.' } : null
}

export async function savePrivacyPrefs(input = {}) {
    const { fail, session } = await owner()
    if (fail) return fail
    const blocked = await normalOnly(session); if (blocked) return blocked
    const prefs = cleanPrefs(input)
    await adminDb.collection('users').doc(session.uid).set({ privacy: { presentation: prefs.presentation, strict: prefs.strict, minutes: prefs.minutes } }, { merge: true })
    await audit(session, 'PRIVACY_PREFS_CHANGED', prefs)
    return view({ mode: 'normal', active: false, hide: [], until: null }, await loadPrefs(session.uid))
}

export async function setPrivacyPin(pin) {
    const { fail, session } = await owner()
    if (fail) return fail
    const blocked = await normalOnly(session); if (blocked) return blocked
    const ref = adminDb.collection('users').doc(session.uid)
    if (pin === null || pin === '') {
        const { FieldValue } = await import('firebase-admin/firestore')
        await ref.set({ privacy: { pinHash: FieldValue.delete(), pinSalt: FieldValue.delete() } }, { merge: true })
        await audit(session, 'PRIVACY_PIN_REMOVED', {})
    } else {
        if (!/^[0-9]{4,6}$/.test(String(pin))) return { error: 'The PIN must be 4 to 6 digits.', field: 'pin' }
        const { hash, salt } = hashPin(String(pin))
        await ref.set({ privacy: { pinHash: hash, pinSalt: salt } }, { merge: true })
        await audit(session, 'PRIVACY_PIN_SET', {})
    }
    return view({ mode: 'normal', active: false, hide: [], until: null }, await loadPrefs(session.uid))
}
