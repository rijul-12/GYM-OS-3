// Step 1 of the data migration: a read-only, complete export of Firebase.
// Writes one JSON-lines file per Firestore collection, every Auth user
// (without password hashes; see BGM_AWS_AUTH_MIGRATION.md) and a list of
// Storage objects. It never writes to Firebase.
//
//   node migration/aws/export-firebase.mjs <output-dir>
//
// Credentials: the same FIREBASE_* variables the app uses, or the emulator
// variables for a rehearsal.
import fs from 'node:fs'
import path from 'node:path'
import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { getStorage } from 'firebase-admin/storage'

const out = process.argv[2]
if (!out) { console.error('usage: export-firebase.mjs <output-dir>'); process.exit(2) }
fs.mkdirSync(out, { recursive: true })

const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
if (!getApps().length) {
  const emulated = !!process.env.FIRESTORE_EMULATOR_HOST
  initializeApp(emulated ? { projectId, storageBucket: bucket } : {
    credential: cert({ projectId, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n') }),
    storageBucket: bucket,
  })
}

// Firestore values → JSON that keeps their type (timestamps stay recognisable).
function plain(v) {
  if (v instanceof Timestamp) return { $ts: v.toDate().toISOString() }
  if (v && typeof v.toDate === 'function') return { $ts: v.toDate().toISOString() }
  if (Array.isArray(v)) return v.map(plain)
  if (v && typeof v === 'object' && v.constructor?.name === 'DocumentReference') return { $ref: v.path }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  return v
}

const manifest = { exportedAt: new Date().toISOString(), projectId, collections: {}, authUsers: 0, storageObjects: 0 }
const db = getFirestore()

async function exportCollection(ref, file) {
  const stream = fs.createWriteStream(file)
  let n = 0, last = null
  for (;;) {
    let q = ref.orderBy('__name__').limit(500)
    if (last) q = q.startAfter(last)
    const snap = await q.get()
    if (snap.empty) break
    for (const d of snap.docs) {
      stream.write(JSON.stringify({ id: d.id, path: d.ref.path, data: plain(d.data()) }) + '\n'); n++
      for (const sub of await d.ref.listCollections()) {
        const subFile = path.join(out, `${ref.id}__${sub.id}.jsonl`)
        fs.appendFileSync(path.join(out, 'subcollections.txt'), `${d.ref.path}/${sub.id}\n`)
        manifest.collections[`${ref.id}/*/${sub.id}`] = (manifest.collections[`${ref.id}/*/${sub.id}`] || 0) + await exportCollection(sub, subFile)
      }
    }
    last = snap.docs[snap.docs.length - 1]
  }
  await new Promise(r => stream.end(r))
  return n
}

for (const c of await db.listCollections()) {
  manifest.collections[c.id] = await exportCollection(c, path.join(out, `${c.id}.jsonl`))
}

const users = fs.createWriteStream(path.join(out, '_auth_users.jsonl'))
let token
do {
  const page = await getAuth().listUsers(1000, token)
  for (const u of page.users) {
    users.write(JSON.stringify({
      uid: u.uid, email: u.email || null, emailVerified: !!u.emailVerified, displayName: u.displayName || null,
      phoneNumber: u.phoneNumber || null, photoURL: u.photoURL || null, disabled: !!u.disabled,
      customClaims: u.customClaims || {}, createdAt: u.metadata.creationTime, lastSignInAt: u.metadata.lastSignInTime || null,
      providers: u.providerData.map(p => p.providerId),
    }) + '\n'); manifest.authUsers++
  }
  token = page.pageToken
} while (token)
await new Promise(r => users.end(r))

try {
  const objs = fs.createWriteStream(path.join(out, '_storage_objects.jsonl'))
  const [files] = await getStorage().bucket().getFiles()
  for (const f of files) {
    objs.write(JSON.stringify({ name: f.name, size: Number(f.metadata.size || 0), contentType: f.metadata.contentType || null, md5: f.metadata.md5Hash || null, updated: f.metadata.updated || null, metadata: f.metadata.metadata || {} }) + '\n')
    manifest.storageObjects++
  }
  await new Promise(r => objs.end(r))
} catch (e) { manifest.storageError = e.message }

fs.writeFileSync(path.join(out, '_manifest.json'), JSON.stringify(manifest, null, 2))
console.log(JSON.stringify(manifest, null, 2))
process.exit(0)
