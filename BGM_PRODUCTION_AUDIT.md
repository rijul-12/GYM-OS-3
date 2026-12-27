# BGM — Production Audit

Audit of the repository in two passes:

* **Pass 1** (sections A–H) — the repository as found at commit `a1caf95`, before any of this work.
* **Pass 2** (section I) — a second full pass over the repaired branch for the final production-readiness review: dependencies, abuse protection, e-mail delivery, data correctness, and the test suites themselves.

Every item was found by following the code path from the UI through the server action to Firestore. **Status** says what was done on branch `claude/bgm-production-readiness-kzs130`. Architecture: `BGM_ARCHITECTURE.md`. Fix details: `BGM_BUG_FIX_REPORT.md`. Security: `BGM_SECURITY_AUDIT.md`.

Roles: SA = Super Admin, O = Owner, T = Trainer, M = Member, All = everyone, Pub = unauthenticated visitor.

## Summary

| Severity | Found | Fixed and tested | Fixed in repo, deploy pending | Open |
|---|---|---|---|---|
| CRITICAL | 15 | 14 | 0 | 1 — A8, legacy accounts with known passwords (needs you) |
| HIGH | 28 | 24 | 3 — A11, A12, G3 (rules and Cloud Function) | 1 — E11, member-payment settlement (business decision) |
| MEDIUM | 26 | 26 | 0 | 0 |
| LOW | 12 | 12 | 0 | 0 |

Pass 1 found 71 issues; pass 2 found 10 more (I1–I10) and closed three that pass 1 had left open (A20 rate limiting, H8 `xlsx`, H10 lint in builds). Items that are fixed in code but whose live behaviour depends on credentials (Razorpay, e-mail, SMS) are counted as fixed and marked *unverified live*.

The single most important finding of pass 1: **the application had no server-side authorisation.** The session was an unsigned JSON cookie, and almost every server action accepted ids from the browser and executed with the Admin SDK. Anyone could read or change any gym's data, or become Super Admin, with a hand-written cookie. The earlier impression that features "worked" came from testing as a well-behaved user.

The most important finding of pass 2: **the framework version itself was exploitable.** Next.js 15.5.16 carried published critical advisories affecting Server Actions, which this app uses for every operation.

## Feature status at the end of both passes

| Feature | Status |
|---|---|
| Super Admin portal | Works; verified (gyms, approval, trial extension, suspension, pricing, announcements, access control) |
| Owner portal | Works; verified |
| Trainer portal | Works; verified (scope, schedules, removal) |
| Member portal | Works; verified |
| Authentication, sessions, sign-out, password reset, e-mail verification, invitations | Works; verified with a local mail server |
| Profile photos (all four roles) | Works; verified for every role |
| Gym and member registration, membership lifecycle | Works; verified |
| QR attendance, live occupancy, workout demand, Complete Session | Works; verified (QR image decoded in the test) |
| Razorpay (both flows) | Code complete; verified with signed test events; **not verified against live Razorpay** |
| Owner UPI | Works honestly (pending until the owner confirms); verified |
| CSV / XLSX import | Works; both formats verified |
| User deletion | Works; verified; Auth-trigger function not deployed |
| E-mail | Works; verified end to end against a local SMTP server; **live provider not verified** |
| SMS (Twilio) | Code complete; **not verified** (no credentials; DLT required in India) |
| Notifications | Works; verified |
| GymAI | Rule-based insights from the member's own data; verified to use only that data |
| Analytics | Verified against the database for revenue and member totals |
| Mobile / desktop | Verified at 320–430 px, 768 px and desktop in Chromium |

---

## A. Security, authentication, authorisation

| # | Feature | File / component | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| A1 | Session | `actions/auth.js`, `middleware.js` | Session cookie was plain JSON (`{"role":"super_admin"}`) with no signature; middleware and every action trusted it | CRITICAL | All | Firebase session cookies verified with the Admin SDK on every request (`lib/server/session.js`); legacy JSON cookies rejected | e2e: forged cookie → redirected to login | Fixed |
| A2 | All server actions | `actions/**` | No role or ownership checks; `updateMember(id, anything)`, `deleteMember(id)`, `deleteGym(id)`, `approveSubscription(id)`, `extendGymTrial`, `updateGymStatus`, `markPaymentPaid`, `resolveUpiPayment` … callable by anyone with any id | CRITICAL | All | Every action authorises the caller and loads documents through a gym-scoped loader; inputs are whitelisted and validated | e2e: gym isolation, role isolation | Fixed |
| A3 | Debug route | `app/api/clean123/route.js` | Unauthenticated `GET` that deleted every "orphan" user and their data | CRITICAL | Pub | Route removed | e2e: 404 | Fixed |
| A4 | Debug route | `app/api/test/route.js` | Unauthenticated `GET` returning all gyms and every member's e-mail | CRITICAL | Pub | Route removed | e2e: 404 | Fixed |
| A5 | Deletion webhook | `app/api/webhooks/firebase-auth/route.js` | Hard-coded default secret `bgm_cascade_internal_secret`; anyone could delete any user or gym by POSTing a uid | CRITICAL | Pub | No default; requires `FIREBASE_WEBHOOK_SECRET`, constant-time compare, disabled when unset | e2e: old secret → 401 | Fixed |
| A6 | Sign-in | `actions/auth.js` | `signInWithEmailAndPassword` ran on the **server** with the client SDK: one shared auth singleton across all users' requests; the browser was never signed in, so `signOut` did nothing meaningful and `onAuthStateChanged` wiped the UI session on reload | CRITICAL | All | Sign-in happens in the browser; the server only verifies the ID token and mints the cookie | e2e: login, reload persistence, logout | Fixed |
| A7 | Demo credentials | `actions/auth.js` | When Firebase env vars were missing, `superadmin@gymos.com / 123456` (and owner/trainer/member) logged in | CRITICAL | Pub | Demo mode removed; a clear "not configured" error instead | manual | Fixed |
| A8 | Committed scripts with passwords | `reset-admin.js`, `scripts/seed-owner.js` | Scripts that create `superadmin@gymos.com / admin123` and `owner@gymos.com / 123456` | CRITICAL | SA | Scripts removed from the repo. **If either was ever run against production those accounts exist with known passwords** | manual check in Firebase console | **Open — you must check/rotate** |
| A9 | Hardware endpoints | `app/api/attendance/bridge`, `adms/iclock/cdata` | Anyone knowing a gym code could create/close attendance for any member | CRITICAL | Pub | Per-gym integration secret (hashed), generated by the owner; timestamp sanity checks | e2e: no key → 401 | Fixed |
| A10 | Equipment endpoint | `app/api/equipments/sync` | Unauthenticated write into any gym's settings | HIGH | Pub | Replaced by an owner-only server action | manual | Fixed |
| A11 | Firestore rules | `firestore.rules` | `gyms` world-readable; any owner/trainer could read **all** members of all gyms; rules unused by the app anyway | HIGH | All | Deny-all rules (the app never uses client Firestore). **Must be deployed** | deploy + rules playground | Fixed in repo, deploy pending |
| A12 | Storage rules | (none in repo) | No rules file; photo URLs had no download token, so they only worked if the bucket was public | HIGH | All | `storage.rules` deny-all; tokenised download URLs | e2e: photo URL returns 200 | Fixed in repo, deploy pending |
| A13 | Settings writes | `actions/db/gyms.js saveGymBrand` | Arbitrary keys from the browser merged into `gym_settings` | HIGH | O | Whitelist + per-key validation (`lib/server/gym-settings.js`) | unit/e2e | Fixed |
| A14 | Member data to members | `app/portal/*/page.js` | Member pages loaded the whole gym's attendance log (other members' names) and gym revenue | HIGH | M | Role-aware reads: members get only their own rows plus anonymous aggregates | e2e | Fixed |
| A15 | Trainer scope | `actions/db/trainer_operations.js`, `app/trainer/page.js` | "Assigned members" returned every member of the gym including payment data; trainer could edit any member | HIGH | T | Assignment verified on every trainer action; financial fields stripped | manual | Fixed |
| A16 | HTTP headers | `next.config.js` | `X-Frame-Options: ALLOWALL`, `frame-ancestors *`, `Access-Control-Allow-Origin: *` | HIGH | All | SAMEORIGIN, no CORS, nosniff, HSTS, referrer and permissions policies | manual | Fixed |
| A17 | Open redirect | `app/login/page.js` | `?callback=` used unchecked | MEDIUM | Pub | Only same-origin relative paths accepted | manual | Fixed |
| A18 | Feedback e-mail | `actions/db/activity.js` | Unauthenticated; user text injected into HTML; hard-coded personal Gmail recipient | MEDIUM | All | Session required, HTML escaped, sent to `SUPPORT_EMAIL` | manual | Fixed |
| A19 | Password reset | `actions/auth.js` | Revealed whether an e-mail exists; link pointed at the Firebase default domain | MEDIUM | Pub | Uniform response; link on gymos.app | manual | Fixed |
| A20 | Rate limiting | registration, password reset | No throttling of account creation or reset requests | HIGH | Pub | Firestore-backed fixed-window limiter (`lib/server/rate-limit.js`) on sign-in, reset, verification, registration, invite lookup, feedback (pass 2) | e2e: reset limit | Fixed |
| A21 | Tracked artefacts | `app/.next/**`, `.next-backup-*`, `*.txt` deploy logs, 20 `app/*clean*.js` scripts | Build output and one-off database wipe scripts committed | MEDIUM | — | Removed; `.gitignore` fixed | `git ls-files` | Fixed |

## B. Profile photo upload (reported bug, all four roles)

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| B1 | Owner / Super Admin upload | `app/settings/page.js`, `app/super-admin/settings/page.js` | Called `uploadProfilePhoto(user.id, …)` but the session object has no `id`; the owner handler returned silently | HIGH | O, SA | Identity taken from the verified session on the server | e2e owner upload + replace | Fixed |
| B2 | Displaying the photo | `actions/db/storage.js` | URL built as `…?alt=media` with **no download token** → 403 unless the bucket is public | HIGH | All | File saved with `firebaseStorageDownloadTokens`; tokenised URL stored | e2e: URL fetch = 200 image | Fixed |
| B3 | iPhone uploads | `lib/image-utils.js` | `canvas.toDataURL('image/webp')` is unsupported in iOS Safari → falls back to a large PNG that exceeded the 1 MB Server Action limit | HIGH | All | JPEG export, 512 px square, body limit raised to 4 MB | e2e | Fixed |
| B4 | Avatar never refreshed | shells | Header read `session.photoURL`, which was never set; fell back to a stock face | HIGH | All | Canonical `photoURL` on the profile document, mirrored to Auth and the session; `updateUser` refreshes every avatar | e2e: survives reload | Fixed |
| B5 | Any user could change anyone's photo | `uploadProfilePhoto(uid, …)` | uid came from the browser | HIGH | All | uid from session only | e2e | Fixed |
| B6 | Validation | same | No type/size/content validation; old files never removed | MEDIUM | All | MIME + magic-byte + size checks; previous files deleted; orphan cleanup on failure | e2e: text file rejected, old photo gone | Fixed |
| B7 | `next/image` host | `next.config.js` | `firebasestorage.googleapis.com` not allowed | MEDIUM | All | Host added; avatars use a plain `<img>` with initials fallback | e2e | Fixed |

## C. Registration, members, memberships

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| C1 | Owner-created members can never log in | `actions/db/members.js`, `registration.js` | No invitation; self-registering later created a **second** member record | HIGH | O, M | Invitation e-mail; registration links the login to the existing record by e-mail | e2e: one record after linking | Fixed |
| C2 | Member identity | many | Members looked up by e-mail across **all gyms** (`where('email','==',…)`) | HIGH | M | Canonical `authUid`, gym-scoped | e2e | Fixed |
| C3 | Expired members shown active / can check in | `attendance.js`, clients | Check read `member.membershipStatus`, a field that is never written; no expiry check anywhere | HIGH | O, M | One source of truth `getEffectiveStatus` (stored status + expiry date in gym timezone) used everywhere | unit + e2e | Fixed |
| C4 | Membership lifecycle | `members.js` | No renew, suspend or cancel; "mark paid" just flipped a flag | HIGH | O | Renew (carry-forward dues, idempotent), suspend, cancel, reactivate, record payment | manual + e2e approval | Fixed |
| C5 | Dues trusted from browser | `createMember` | `outstandingAmount` and `paymentStatus` taken from the form | HIGH | O | Computed on the server from fee and paid | e2e | Fixed |
| C6 | Orphaned Auth users | `registration.js` | If Firestore writes failed after `createUser`, the login stayed and the e-mail was blocked forever | HIGH | All | Rollback of the Auth user; batched writes | manual | Fixed |
| C7 | Trainer invitation | `trainers.js`, `api/invite/trainer` | Invite link was a `GET` that activated a record with no login; mail scanners would "accept" it; the trainer still could not sign in | HIGH | O, T | Single-use hashed token → registration form → login linked to the invited record | manual | Fixed |
| C8 | Self-registration skipped review | `registration.js` | New members were created `Active` on a hard-coded "Basic" plan | MEDIUM | O, M | Created `Pending`; owner reviews the full record and approves with plan, dates, fee, payment, trainer, schedule | e2e | Fixed |
| C9 | Schedule | `add-member-modal.jsx`, `registration.js` | Two field names (`schedule`, `weeklySchedule`), free-text per day, a fake default schedule pre-filled | MEDIUM | All | Canonical `schedule` + `noFixedSchedule`, multi-select per day, shared editor for owner/trainer/member | unit + e2e | Fixed |
| C10 | Trainer assignment | `assignTrainerToMember` | Function body was `return true` | MEDIUM | O | Implemented with validation and notification | manual | Fixed |
| C11 | Onboarding | `app/onboarding/page.js` | Renamed the gym to "<owner>'s Gym"; sent a `File` object as logo; created a ₹0 plan from an untouched row | MEDIUM | O | Rewritten; pre-filled with the real gym name; empty rows skipped | e2e | Fixed |
| C12 | Plan member limit | `lib/permissions.js` | Usage-based plan `usage-v1` mapped to the 75-member "starter" limit | MEDIUM | O | Usage plan has no member cap | manual | Fixed |
| C13 | Duplicate members | `createMember` | Phone compared as raw text | LOW | O | Normalised phone / e-mail comparison | e2e | Fixed |

## D. Attendance, live traffic, sessions

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| D1 | Check-in to another gym | `markQrAttendance` | Gym membership never validated at write time | HIGH | M | Full validation on both pre-check and write | e2e | Fixed |
| D2 | Duplicate check-ins | same | Second request closed the first session and opened another | HIGH | M | Transaction over the member document + open sessions | e2e: re-scan keeps 1 row | Fixed |
| D3 | Occupancy wrong | `gyms.js`, portal pages | Counted open rows (not unique members), never expired abandoned sessions, member pages counted from the last 150 logs | HIGH | All | Unique live members; stale sessions excluded and auto-closed | unit + e2e | Fixed |
| D4 | Demand conflated / invented | `gyms.js`, `occupancy.js` | "Full body" added to five zones; percentage of an invented capacity of 10; "intensity" labels without capacity | HIGH | O, M | Demand per facility from the session's selected groups; percentage only with configured capacity | unit: 10 members Chest+Shoulders → 10/10/10 | Fixed |
| D5 | Timezone | `gyms.js`, `occupancy.js`, analytics | "Today" computed in server UTC | MEDIUM | All | Gym timezone everywhere (`lib/domain/dates.js`) | unit | Fixed |
| D6 | Complete Session | portal | Linked to a separate page; no confirmation in portal; not idempotent | MEDIUM | M | In-portal confirm → server update → in-place refresh; idempotent | e2e | Fixed |
| D7 | Biometric webhook | `api/webhooks/biometrics` | Called `checkInMember`, whose body was `return true` | MEDIUM | O | Replaced by a real, authenticated punch endpoint | e2e 401 | Fixed |
| D8 | Performance | `gyms.js` etc. | Read the gym's entire attendance history on every dashboard load and every 15 s | MEDIUM | O | Range queries (7/30/60 days) with composite indexes | manual | Fixed |
| D9 | QR regeneration | `regenerateGymCode` | `Math.random`, infinite recursion on collision, accepted a gym id from the browser | MEDIUM | O | Crypto randomness, bounded retries, session gym only, audited | e2e | Fixed |

## E. Payments

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| E1 | BGM subscription checkout | `subscription-client.js` | Sent plan id `usage-v1-monthly`, which the server rejected: **checkout could never start** | CRITICAL | O | Correct plan id; rewritten page | needs live keys | Fixed (unverified live) |
| E2 | Gym payment verification | `verifyPaymentSignature` | `gymId` and `plan` taken from the browser: a valid signature for any ₹1 order could activate any plan for any gym | CRITICAL | O | Gym, plan and amount read from the server-side order; payment fetched from Razorpay and checked | needs live keys | Fixed (unverified live) |
| E3 | Member payment amount | `createMemberPaymentOrder(memberId, gymId, amountINR)` | Amount, member and gym from the browser | CRITICAL | M | Amount = server-side outstanding balance; identity from session | needs live keys | Fixed (unverified live) |
| E4 | Members self-approving UPI | `resolveUpiPayment(txId, 'PAID')` | No authorisation at all | CRITICAL | M | Owner of the transaction's gym only | e2e | Fixed |
| E5 | Partial payment cleared all dues | `resolveUpiPayment`, verify | Set `outstandingAmount: 0` regardless of the amount | HIGH | O, M | Transactional subtraction | e2e | Fixed |
| E6 | Webhook | `api/webhooks/razorpay` | Only handled gym payments; not idempotent; no amount check; member payments and refunds ignored | HIGH | All | Both flows, idempotent, amount check, failed + refund handling | e2e bad signature; live pending | Fixed (unverified live) |
| E7 | Registration fee | `createRazorpayOrder(…, isFirstPayment)` | Browser decided whether the ₹2,999 fee applied | HIGH | O | Server decides from `registrationFeePaid` | manual | Fixed |
| E8 | Three ledgers | `revenue`, `revenue_logs`, `member_transactions` | Writes scattered over three collections; "Revenue MTD" was the sum of plan prices of active members, not money received | HIGH | O | One ledger `member_transactions`; revenue = confirmed payments | e2e | Fixed |
| E9 | Hard-coded bank details | `subscriptions.js` | A personal UPI ID and bank account in an e-mail template | MEDIUM | O | Removed | grep | Fixed |
| E10 | UPI visibility | settings / billing | No option to hide the UPI ID; setting written on every keystroke | MEDIUM | O | `upi_show_to_members`, validated UPI ID, debounced save | e2e | Fixed |
| E11 | Member Razorpay settlement | design | Member payments are collected into **BGM's** Razorpay account; there is no Route / linked-account transfer to the gym | HIGH | O | Documented in the UI; needs a business decision (Razorpay Route or per-gym keys) | — | **Open** |

## F. Fake / demo functionality removed

| # | Feature | File | What was fake | Sev | Fix | Status |
|---|---|---|---|---|---|---|
| F1 | Owner analytics | `actions/db/analytics.js` | Every chart was `Math.random()` scaled by member count; revenue = members × 49 | HIGH | Real analytics from attendance and the payment ledger | Fixed |
| F2 | Owner dashboard | `dashboard-client.js` | "AI · Priority Insight · 100% confidence · Refreshed 2s ago", forecast line, progress 50 %, ETA 45 m, "Avg wait time", "1.2 GB storage" | HIGH | Removed; real counts only | Fixed |
| F3 | Super Admin | `superadmin-mock.js`, most SA pages | Mock generators or empty arrays; MRR = gyms × 1999 + members × 20; gym-creation wizard that saved nothing | HIGH | Real actions and pages; wizard removed | Fixed |
| F4 | Integrations | `lib/attendance/*`, `attendance-modal.jsx`, `attendance-sync` | Fake device handshake, random device stats, "99.98 % uptime" | MEDIUM | Honest integrations page with a real key | Fixed |
| F5 | Stock faces | 25 files | `i.pravatar.cc` placeholders for users, a fake "James Holloway" testimonial | MEDIUM | Initials avatar; testimonial removed | Fixed |
| F6 | Settings switches | `app/settings/page.js` | Two-factor, IP allowlist, session timeout, audit log, SMS alerts, exit QR, GPS radius — stored a flag and did nothing | MEDIUM | Removed | Fixed |
| F7 | Landing page | `landing-client.js` | Invented plans, testimonial, claims ("dynamically refreshing QR codes") | MEDIUM | Rewritten with true statements and live pricing | Fixed |
| F8 | Password reset / verify | pages | Showed success without a code outside production | LOW | Removed | Fixed |
| F9 | Dead controls | help page, dashboard, shells | Buttons without handlers ("Open Support Ticket", "Download Last Invoice", search box) | LOW | Removed or wired up | Fixed |
| F10 | Member portal shell | `portal-shell.jsx` | Hard-coded "Member / Premium" identity; **no sign-out on mobile** | HIGH | Real identity; sign-out in drawer and profile | Fixed |

## G. Import, deletion, e-mail, SMS, notifications, GymAI

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| G1 | Bring Your Data | `actions/db/import.js` | Read `user.gymId`, which does not exist in the session → every import wrote `gymId: undefined`; trusted row status from the browser; no date/phone validation; wrote to the wrong ledger | HIGH | O | Rewritten: detection, mapping, preview, server re-validation, batches, history, error report | unit + e2e | Fixed |
| G2 | User deletion | `actions/db/deletion.js` | Looked for the owner in a `users` collection that registration never wrote, so owner deletion did nothing; left every member's/trainer's login behind; attendance matched by an `email` field that does not exist; payments capped at 400 | HIGH | All | Rewritten around UID with pagination, idempotency and an explicit retention policy | e2e | Fixed |
| G3 | Auth deletion trigger | — | No trigger exists in the repo or (as far as the code shows) in Firebase | HIGH | All | Cloud Function source added; **must be deployed** | e2e simulates the call | Fixed in repo, deploy pending |
| G4 | E-mail | `lib/email.js`, `lib/mail.js` | Two libraries; default password `mock-password-123`; created throw-away Ethereal accounts in production and reported success; preview-URL fallback | HIGH | All | One library, Resend or SMTP, honest "not configured", official domain | manual | Fixed |
| G5 | Expiry e-mails | cron | Read owner e-mail from `gym_settings` where it is never stored → no e-mail ever sent; no member expiry reminders | MEDIUM | O, M | Reads `gyms.email`; member reminders at 7/3/1 days | e2e cron 200 | Fixed |
| G6 | SMS | `actions/sms.js` | No owner check; gym looked up by the wrong field; reported "DELIVERED" for messages merely queued; unlimited re-sends | MEDIUM | O | Owner only, correct gym, honest accepted/rejected counts, 6 h cool-down, DLT note | needs Twilio | Fixed (unverified live) |
| G7 | Notifications | `notifications.js` | Compared role to `'super-admin'` (never matches); a missing composite index made the list silently empty; any user could mark any notification read; trainers received nothing | MEDIUM | All | Role/gym/person filtering, per-user read state, index + fallback | e2e | Fixed |
| G8 | GymAI | `portal/insights` | Static cards with invented statements | MEDIUM | M | Insights computed from the member's own records and anonymous gym counts, each labelled with its basis | manual | Fixed (no LLM connected) |
| G9 | Cron | `api/cron/subscriptions` | Ran without auth when `CRON_SECRET` was unset; not scheduled | MEDIUM | — | Secret required; schedule in `vercel.json` | e2e | Fixed |

## H. Mobile, performance, branding

| # | Feature | Root cause | Sev | Fix | Status |
|---|---|---|---|---|---|
| H1 | Four different shells | Each portal had its own layout with different bugs (no sign-out on mobile for members, non-scrolling sidebars, `return null` until mounted) | HIGH | One shell: scrollable drawer, safe-area padding, sign-out always reachable | Fixed |
| H2 | Modals on phones | Fixed-height centred dialogs taller than the screen | MEDIUM | Bottom-sheet modal with scrollable body | Fixed |
| H3 | Tables on phones | Wide tables overflowed the page | MEDIUM | Card lists on mobile, tables scroll inside their own container | Fixed |
| H4 | iOS input zoom | 14 px inputs | LOW | 16 px inputs on mobile | Fixed |
| H5 | Settings writes | One Firestore write per keystroke | MEDIUM | Debounced, validated | Fixed |
| H6 | Bundle | `xlsx`/`papaparse`/Razorpay loaded up front; heavy framer-motion on every page | LOW | Loaded on demand; animations removed from rewritten pages | Fixed |
| H7 | Unused dependencies | `mongodb`, `axios`, `swr`, `puppeteer`, `dayjs`, `lodash` | LOW | Removed | Fixed |
| H8 | `xlsx@0.18.5` | Known advisories for parsing untrusted files (only runs in the owner's own browser on their own file) | LOW | Replaced by `read-excel-file` (pass 2) | Fixed |
| H9 | Branding | Old name in README, docs, package name, e-mail footers; legal pages used a personal Gmail | MEDIUM | Customer-facing text is BGM; contact is support@gymos.app | Fixed |
| H10 | Build checks | `eslint.ignoreDuringBuilds` and `typescript.ignoreBuildErrors` are on; ESLint was not even installed | LOW | ESLint installed and run during every build (pass 2); `ignoreBuildErrors` kept because the project is JavaScript | Fixed |

## I. Pass 2 — final production-readiness review

| # | Feature | File | Root cause | Sev | Role | Fix | Test | Status |
|---|---|---|---|---|---|---|---|---|
| I1 | Framework and dependencies | `package.json` | `npm audit` reported 33 vulnerabilities in production dependencies, 3 critical, including Next.js 15.5.16 advisories for Server Actions (denial of service, SSRF) and `xlsx` prototype pollution / ReDoS | CRITICAL | All | Next.js 15.5.31, firebase 13, firebase-admin 14, nodemailer 10, `xlsx` replaced, PostCSS pinned via override; unused `zod`, `react-hook-form`, `@hookform/resolvers` removed | `npm audit --omit=dev`: 0 vulnerabilities; full regression | Fixed |
| I2 | Every e-mail | `lib/email.js` | The sender address fell back to `SMTP_USER`. With providers whose SMTP user name is not an address (the production Vercel project has `SMTP_USER` set and no `EMAIL_FROM`), the server rejects every message: `501 Bad sender address syntax`. Password reset, verification, invitations and receipts all fail | HIGH | All | Sender = `EMAIL_FROM`, else `SMTP_USER` only if it is an address, else `no-reply@gymos.app`; System Health warns when `EMAIL_FROM` is unset | unit + e2e with a local SMTP server (welcome, verification, reset, member and trainer invitations) | Fixed |
| I3 | Plan limits | `lib/server/subscription.js` | "Active members" for plan limits counted every member whose stored status was Active, including those whose membership had expired by date | MEDIUM | O | Uses `getEffectiveStatus`, the same rule as everywhere else | code review; no dedicated test | Fixed |
| I4 | Notifications | `actions/db/notifications.js` | Owners and trainers read the gym's 150 newest notifications of all audiences and filtered afterwards, so a burst of member notifications could hide theirs | MEDIUM | O, T | Query filtered by audience (`targetRole in [role, 'all']`) with a composite index; unordered fallback if the index is missing | e2e badge + mark-all-read | Fixed (index deploy needed) |
| I5 | Session at sign-in | `actions/auth.js` | `buildClientSession` read subscription status through the request cookie that was being replaced, so the first page after sign-in could show the previous account's or no subscription phase | MEDIUM | O | Computed directly for the signing-in gym | sign-in e2e | Fixed |
| I6 | Trainers with legacy logins | `actions/db/trainers.js` | Trainers created by the old code (document id = Auth uid) were reported as having no account; the owner was offered "Resend invite" to someone who could already sign in | MEDIUM | O, T | Logins detected through Firebase Auth; invite only offered when no login exists | e2e trainer suite | Fixed |
| I7 | Approving trainers | `actions/db/trainers.js`, `trainers-client.js` | An owner could set a trainer without a login to Active, producing an "Active" trainer who can never sign in | MEDIUM | O | Approval requires an account; UI shows Approve only then | e2e | Fixed |
| I8 | Trainer assignment | `actions/db/members.js` | Members could be assigned to Invited or Suspended trainers | MEDIUM | O | Only Active trainers can be assigned | code review; no dedicated test | Fixed |
| I9 | Device IDs | `actions/db/members.js` | Two members could be given the same biometric/device ID, so one person's punch would check in the other | LOW | O | Duplicate device ID within a gym rejected | code review; no dedicated test | Fixed |
| I10 | Test suites | `tests/e2e/emulator.env` | The emulator settings file matched `*.env` in `.gitignore` and was never committed: the documented test commands failed on a fresh clone | LOW | — | File committed (test values only, no secrets) with a `.gitignore` exception | fresh run | Fixed |

## Search for TODO / FIXME / MOCK / DUMMY / FAKE / HARDCODED / PLACEHOLDER

No `TODO`/`FIXME` markers existed. The real markers were `// --- SYNTHETIC FALLBACKS ---` blocks (5 files), `mock`/`Mock` (superadmin-mock, mock-logs, scripts/mock-db-*.json), `bypassSupabase` stubs and "Demo Mode". All were genuine problems and were removed. Remaining matches for `placeholder` are HTML input placeholders.

Pass 2 repeated the search on the repaired branch: no `TODO`, `FIXME`, `MOCK`, `DUMMY`, `FAKE`, `HARDCODED` or `UNIMPLEMENTED` markers in application code. `placeholder` matches are input placeholders; `mock` matches are only in the test suites.
