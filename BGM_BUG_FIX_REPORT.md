# BGM — Bug Fix Report

What was fixed, why it was broken and how the fix was checked. The full issue list with every file and status is in `BGM_PRODUCTION_AUDIT.md`; this report groups the fixes by workflow and explains the root causes.

Branch: `claude/bgm-production-readiness-kzs130`, 8 commits on top of `a1caf95`. `main` is untouched and nothing was deployed to production.

## Numbers

* 81 issues found (15 critical, 28 high, 26 medium, 12 low).
* 76 fixed in code and tested on the Firebase emulators.
* 3 fixed in the repository but only effective once deployed (Firestore rules, Storage rules, Auth-deletion Cloud Function).
* 2 open, both outside code: legacy accounts with known passwords (A8) and how member payments are settled to gyms (E11).

## Root causes, in order of impact

1. **The server trusted the browser.** The session was an unsigned JSON cookie, and server actions took `gymId`, `uid`, role, amounts and statuses from the client while running with Admin SDK privileges. *Fix:* Firebase session cookies verified on every request; identity, role and gym taken only from signed claims; every document loaded through a gym-scoped loader; inputs whitelisted. *Check:* a static test fails the build if any exported Server Action lacks a guard or accepts an identity parameter; e2e tests forge cookies and cross gyms.
2. **Sign-in ran on the server with the browser SDK.** One shared auth object served every request, so sign-out could not work and reloads lost the session. *Fix:* sign in in the browser, exchange the ID token for a session cookie; sign-out calls Firebase `signOut` and deletes the session cookie.
3. **Several sources of truth.** Membership status was stored in a field nobody wrote; payments went to three ledgers; schedules had two field names; members were identified by e-mail across gyms. *Fix:* one canonical field each (`getEffectiveStatus`, `member_transactions`, `schedule` + `noFixedSchedule`, `authUid`), with readers that still understand old documents.
4. **Fake data presented as real.** Analytics were `Math.random()`, dashboards showed invented AI insights and percentages, the Super Admin was largely mock data. *Fix:* every figure is computed from stored records; anything without data says so.
5. **Out-of-date dependencies with published critical advisories** (pass 2). *Fix:* upgrades; `npm audit` for production dependencies is clean.
6. **An e-mail sender address that providers reject** (pass 2). *Fix:* a valid sender is always used; System Health warns about missing `EMAIL_FROM`.

## Fixes by workflow

| Workflow | What was broken | What it does now | Verified by |
|---|---|---|---|
| Sign-in / sign-out / sessions | Unsigned cookie; server-side client SDK; sign-out did nothing reliable | Verified session cookies (24 h, or 14 days with "remember me"); sign-out clears both Firebase and the cookie; suspended gyms and removed trainers lose access on the next request | e2e |
| Password reset, e-mail verification | Revealed whether an account exists; links to the Firebase domain; sender rejected by SMTP | Uniform responses, rate-limited, links on gymos.app, valid sender | e2e against a local SMTP server: link received, followed, password changed / e-mail verified |
| Invitations | Trainer invite was a GET that activated a record with no login; members had no invitation | Single-use hashed tokens; link only opens the pre-filled registration form; login is linked to the invited record | e2e |
| Profile photos | `user.id` undefined; URLs without a download token; WebP export fails on iPhone | One uploader and one server path for all roles; JPEG compression; tokenised URL; Auth `photoURL` mirrored; replace and remove | e2e for member, owner, trainer and Super Admin |
| Gym registration | Partial records on failure; duplicates possible | Gym, settings, trial, owner profile and unique code written together; rolled back on failure; duplicates rejected | e2e |
| Member creation and approval | Dues from the browser; self-registration created duplicates and skipped review | Review step; dues computed on the server; self-registrations are Pending until the owner approves with plan, dates, fee, payment, trainer and schedule | e2e |
| Membership lifecycle | No renew, suspend or cancel; expired members shown active | Renew (dues carried forward, duplicate renewal rejected), suspend, reactivate, cancel, record payment; expiry from the date | e2e |
| QR attendance | No gym or membership validation at write time; duplicates | Validates gym, current QR code and membership; transactional check-in; one active QR per gym, regeneration invalidates the old one | e2e incl. two tabs checking in at once, offline retry, decoding the QR image |
| Live traffic / demand | Counted rows not people; added "full body" to five zones; invented capacity | Unique occupancy; demand per facility; percentages only with a configured capacity; no calories | unit + e2e (10 members Chest + Shoulders → occupancy 10, Chest 10, Shoulders 10) |
| Complete Session | Separate page, no confirmation, not idempotent | Confirm → server update with checkout time → in-place refresh; second click is a no-op | e2e |
| Razorpay | Plan id rejected (checkout never started); gym, plan and amount from the browser; webhook ignored member payments | Server-side orders and amounts; signature + API confirmation; idempotent webhook for both flows, failures and refunds | signed test events; **not verified live** |
| Owner UPI | Members could mark their own payments paid; partial payment cleared all dues | Claims stay `PENDING_VERIFICATION` until the owner confirms; amounts subtracted in a transaction | e2e |
| Bring Your Data | Every import wrote `gymId: undefined` | Detect → map → preview → validate → confirm → import → report; batch id, history, error report; nothing written before confirmation | unit + e2e for CSV and XLSX (with real Excel date cells) |
| User deletion | Owner deletion did nothing; logins left behind | UID-based, paginated, idempotent cleanup with a retention policy for financial and audit records | e2e incl. member self-deletion |
| Notifications | Role compared to a value that never matched; missing index made lists empty; anyone could mark anything read; audience starvation | Per-role, per-gym, per-person queries with an index; per-user read state; mark all read | e2e |
| Analytics | Random numbers | Computed from attendance and the payment ledger in the gym's timezone | e2e compares revenue and member totals with the database |
| GymAI | Static invented statements | Insights from the member's own records, each stating its basis | e2e checks the visit count is the member's own |
| Super Admin | Mock data; wizard that saved nothing | Real gyms, owners, subscriptions, analytics, audit log, announcements, pricing, system health | e2e: approve gym, extend trial (audited), suspend gym, pricing, targeted announcement |
| Trainers | Legacy logins not detected; trainers without logins could be approved or assigned | Login detection; approval needs an account; only Active trainers can be assigned; removal keeps members and unassigns them | e2e |
| Mobile | Four shells with different bugs; no sign-out for members on mobile | One responsive shell; bottom-sheet modals; card lists on phones | 446 layout checks at 8 widths |

## Files modified

`git diff --stat a1caf95` lists every file (853 files, about 20,300 lines added and 30,000 removed; most removals are committed build output and one-off scripts). Pass 2 changed:

* `package.json`, `package-lock.json` — upgrades, `xlsx` → `read-excel-file`, unused packages removed, PostCSS override, test-only dev dependencies.
* `lib/server/rate-limit.js` (new); `actions/auth.js`, `actions/db/registration.js`, `actions/db/activity.js` — rate limits.
* `lib/email.js`, `actions/db/superadmin.js` — sender address and health warning.
* `lib/server/subscription.js`, `actions/db/notifications.js`, `actions/db/members.js`, `actions/db/trainers.js`, `app/trainers/trainers-client.js`, `app/dashboard/import/import-client.js` — fixes I3–I9.
* `firestore.indexes.json` — notifications index; TTL on `rate_limits.expireAt`.
* `next.config.js` — lint during builds.
* `components/ui/form.jsx` — deleted (unused).
* Tests: `tests/unit/authz.test.mjs`, `tests/unit/email.test.mjs`, `tests/e2e/lifecycle.mjs` (new); `tests/e2e/emulator.env` (committed); small robustness changes to the other suites.

## Database / schema changes

No destructive migration. Existing documents keep working; readers accept legacy field names. Additive in pass 2: collection `rate_limits` (short-lived counters; expire through the TTL policy) and one composite index on `notifications`. Pass 1 changes are listed in `BGM_FINAL_PRODUCTION_REPORT.md` §8.
