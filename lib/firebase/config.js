// Firebase settings that follow from the project id. Setting them explicitly
// still wins; leaving them out saves space in AWS Amplify's 4 KB variable limit.
// (NEXT_PUBLIC_ values are inlined at build time, so this works in the browser too.)
export const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || ''

export const firebaseAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (firebaseProjectId ? `${firebaseProjectId}.firebaseapp.com` : undefined)

// Projects created since late 2024 use <id>.firebasestorage.app (older ones <id>.appspot.com).
export const firebaseStorageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || (firebaseProjectId ? `${firebaseProjectId}.firebasestorage.app` : '')
