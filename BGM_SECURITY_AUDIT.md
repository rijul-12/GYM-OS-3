# BGM — Security Audit

Scope: authentication, authorisation, gym isolation, Firestore and Storage rules, API routes, payments, webhooks, uploads, invitations, account deletion, secrets, input validation, rate limiting and dependencies. Method: reading every server action and route handler, automated tests on the Firebase emulators, `npm audit`, and a static test over all Server Actions.

**Result:** no known critical or high vulnerability remains **in the code**. Three things outside the code still have to happen before the production system is as secure as the code (§4).

## 1. How access control works now

* **Identity.** The browser signs in with Firebase Auth and exchanges the ID token for an httpOnly, `SameSite=Lax` Firebase **session cookie** (`Secure` in production) (24 hours, or 14 days with "remember me"). The server verifies it with the Admin SDK on every request, including a revocation check.
* **Role and gym** come only from signed custom claims (`role`, `gymCode`). No action accepts a user id, gym id, role, price, payment status or subscription status from the client.
* **Every Server Action** starts with a guard (`authorize`, `requireRole`, `getSession`, or a context helper built on them). `tests/unit/authz.test.mjs` parses every exported action and fails if one has no guard or takes an identity parameter; the public exceptions (sign-in, registration, password reset, invitation lookup, public landing statistics) are listed in the test with reasons.
* **Gym isolation.** Documents are loaded through `getGymScopedDoc`, which refuses any document whose `gymId` differs from the session's.
* **Revocation.** A suspended gym, a pending gym's owner, and an inactive or removed trainer lose access on the next request. Sign-out runs Firebase `signOut` in the browser and deletes the session cookie; it does not revoke the cookie server-side (see §4).
* **Client database access is disabled.** `firestore.rules` and `storage.rules` deny everything; the app only uses the Admin SDK on the server. (Deployment pending — see §4.)

## 2. Findings and their status

| ID | Finding | Severity | Status |
|---|---|---|---|
| A1 | Unsigned JSON session cookie — anyone could become Super Admin | CRITICAL | Fixed |
| A2 | Server actions without authorisation, ids from the browser | CRITICAL | Fixed; guarded by a static test |
| A3, A4 | Unauthenticated routes that deleted users / dumped all gyms' member e-mails | CRITICAL | Removed |
| A5 | Deletion webhook with a hard-coded default secret | CRITICAL | Secret mandatory, constant-time compare |
| A6 | Sign-in on the server with the browser SDK (shared auth state) | CRITICAL | Fixed |
| A7 | Demo credentials active when configuration was missing | CRITICAL | Removed |
| A8 | Scripts that created `superadmin@gymos.com / admin123` and `owner@gymos.com / 123456` | CRITICAL | Scripts removed. **Accounts may still exist in production — you must check** |
| A9 | Hardware attendance endpoints open to anyone with a gym code | CRITICAL | Per-gym hashed key |
| E1–E4 | Payment parameters from the browser; members could approve their own UPI payments | CRITICAL | Fixed |
| I1 | Next.js 15.5.16 with critical Server Action advisories; 33 vulnerable production packages | CRITICAL | Upgraded; `npm audit --omit=dev` = 0 |
| A10–A16 | Open settings writes, world-readable rules, trainer over-exposure, permissive headers (`ALLOWALL`, CORS `*`) | HIGH | Fixed (rules deploy pending) |
| A20 | No rate limiting on sign-in, registration, password reset | HIGH | Fixed (pass 2) |
| B5 | Any user could change anyone's photo | HIGH | Fixed |
| A17–A19 | Open redirect; HTML injection in feedback e-mail; account enumeration on reset | MEDIUM | Fixed |

## 3. Controls by area

| Area | Control |
|---|---|
| Payments | Amounts, plans, gym and member always derived on the server. Razorpay signature verified and the payment fetched from the Razorpay API to confirm order, amount and capture. Webhook signature checked (raw body, constant time) and processing is idempotent. Refunds and failures handled. Secrets only in server variables. |
| UPI | A member can only *claim* a payment (`PENDING_VERIFICATION`); only the owner of that gym can confirm or reject it. The UPI ID is returned only to signed-in members of that gym and only when the owner enables it. |
| Uploads | Type, magic bytes and size checked on the server; JPEG re-encoding in the browser; paths derived from the session uid; previous files deleted. |
| Invitations | 32-byte random tokens, stored as SHA-256 hashes, single use, expiring; opening the link changes nothing. |
| Deletion | Webhook authenticated by a mandatory secret; deletion is UID-based and idempotent; Super Admin accounts cannot be deleted through self-service. |
| Rate limiting | Fixed-window counters in Firestore (`rate_limits`, auto-expiring): sign-in 200 per IP per 10 min; password reset 50 per IP and 3 per e-mail per hour; verification e-mail 5 per user per hour; registration 100 per IP and 5 per e-mail per hour; invitation lookup 60 per IP per hour; feedback 10 per user per hour. |
| Headers | HSTS, `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, `nosniff`, strict referrer policy, permissions policy; no CORS. |
| Cron and maintenance | `/api/cron/subscriptions` requires `CRON_SECRET`; no unauthenticated maintenance routes remain. |
| Secrets | No secrets in the repository; `.env*` ignored (only the emulator file with test values is committed). Only `NEXT_PUBLIC_` Firebase web config and the Razorpay key id reach the browser, which is intended. Logs contain error codes, not customer data. |
| Audit trail | Sensitive owner and Super Admin actions are written to `audit_logs`. |

## 4. Residual risks and required actions

| Risk | Severity | What to do |
|---|---|---|
| Legacy accounts with known passwords may exist (A8) | CRITICAL | Check Firebase Authentication for `superadmin@gymos.com` and `owner@gymos.com`; delete them or set strong passwords and revoke their sessions |
| Old permissive Firestore rules stay active until the new ones are deployed (A11, A12) | HIGH | `firebase deploy --only firestore:rules,firestore:indexes,storage` (see `BGM_DEPLOYMENT_CHECKLIST.md`) |
| Auth deletions do not clean up data until the Cloud Function is deployed (G3) | HIGH | Deploy `firebase/functions` (Blaze plan) and set `FIREBASE_WEBHOOK_SECRET` |
| Sign-out deletes the cookie but does not revoke it server-side, so a cookie copied off a device before sign-out stays valid until it expires (max 14 days) | LOW | Revoking would sign the user out on every device. A per-device revocation list is the clean fix; until then, removing a trainer or suspending a gym does cut access immediately |
| Rate limiter fails open if Firestore is unreachable | LOW | Deliberate: a database outage should not lock everyone out. Firebase App Check would add a second layer |
| No full Content-Security-Policy (only `frame-ancestors`) | MEDIUM | A strict CSP needs nonces for Next.js inline scripts and the Razorpay checkout script; test on staging before enabling |
| Super Admin accounts are created manually (custom claim) | LOW | By design; keep the number of Super Admins small and use strong passwords |
| Member payments settle into BGM's Razorpay account (E11) | HIGH (business) | Decide on Razorpay Route or per-gym keys before taking member payments at scale |
| Not tested against real Firebase, Razorpay, e-mail or Twilio | — | Covered by the staging steps in the deployment checklist |

## 5. Dependency audit

`npm audit --omit=dev` on the final branch: **0 vulnerabilities** (before pass 2: 33, of which 3 critical). Dev-only tooling (test helpers, ESLint) is not shipped to users.
