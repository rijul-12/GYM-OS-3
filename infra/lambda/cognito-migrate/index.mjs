// Cognito user-migration trigger: moves a BGM user from Firebase Auth to Cognito
// the first time they sign in, keeping their password.
//
// Firebase never releases password hashes in a form Cognito can import, so the
// password is checked once against Firebase itself (the same check the app
// makes today). If it is right, Cognito creates the user with that password and
// Firebase is never asked again for this person. The same applies to "forgot
// password": a user who has not signed in since the move is created in Cognito
// so the reset code can be sent.
//
// The Firebase uid becomes the custom:legacy_uid attribute, which is the key
// of the user's row in app_users. Role and gym come from the database, never
// from the request.
import { RDSDataClient, ExecuteStatementCommand } from '@aws-sdk/client-rds-data'
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager'

const FAIL = 'Incorrect username or password.'   // same message as a wrong password, so accounts cannot be probed

let apiKey
export const deps = {
  async firebaseKey() {
    if (!apiKey) apiKey = (await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: process.env.FIREBASE_KEY_SECRET_ARN }))).SecretString.trim()
    return apiKey
  },
  async firebaseSignIn(email, password) {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(await deps.firebaseKey())}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: false }), signal: AbortSignal.timeout(5000),
    })
    const body = await r.json().catch(() => ({}))
    if (r.ok && body.localId) return { uid: body.localId }
    return { error: body?.error?.message || `HTTP ${r.status}` }
  },
  async findUser(where, value) {
    const sql = `select id, email, role, gym_id, name, status from bgm.app_users where ${where === 'id' ? 'id = :v' : 'lower(email::text) = lower(:v)'}`
    const r = await new RDSDataClient({}).send(new ExecuteStatementCommand({
      resourceArn: process.env.DB_CLUSTER_ARN, secretArn: process.env.DB_SECRET_ARN, database: process.env.DB_NAME,
      sql, parameters: [{ name: 'v', value: { stringValue: value } }], formatRecordsAs: 'JSON',
    }))
    return JSON.parse(r.formattedRecords || '[]')[0] || null
  },
}

const attributes = u => ({
  email: u.email, email_verified: 'true', 'custom:legacy_uid': u.id,
  'custom:role': u.role, 'custom:gym_id': u.gym_id || '', ...(u.name ? { name: u.name } : {}),
})

export async function handler(event) {
  const email = String(event.userName || '').trim()
  if (event.triggerSource === 'UserMigration_Authentication') {
    const res = await deps.firebaseSignIn(email, event.request?.password || '')
    if (!res.uid) {
      console.log(JSON.stringify({ outcome: 'firebase_refused', reason: res.error }))   // never log the e-mail or password
      throw new Error(FAIL)
    }
    const user = await deps.findUser('id', res.uid)
    if (!user || user.status !== 'active') { console.log(JSON.stringify({ outcome: 'no_active_app_user', uid: res.uid })); throw new Error(FAIL) }
    event.response.userAttributes = attributes(user)
    event.response.finalUserStatus = 'CONFIRMED'
    event.response.messageAction = 'SUPPRESS'
    console.log(JSON.stringify({ outcome: 'migrated', uid: user.id, role: user.role }))
    return event
  }
  if (event.triggerSource === 'UserMigration_ForgotPassword') {
    const user = await deps.findUser('email', email)
    if (!user || user.status !== 'active') { console.log(JSON.stringify({ outcome: 'reset_unknown' })); throw new Error(FAIL) }
    event.response.userAttributes = attributes(user)
    event.response.messageAction = 'SUPPRESS'
    console.log(JSON.stringify({ outcome: 'migrated_for_reset', uid: user.id }))
    return event
  }
  throw new Error(`unexpected trigger ${event.triggerSource}`)
}
