# BGM — Final Production Report

Branch `claude/bgm-production-readiness-kzs130` (8 commits on top of `a1caf95`). `main` is untouched. Nothing was deployed to production.

## Verdict

# READY FOR STAGING — NOT READY FOR PRODUCTION

**The code is ready.** Every workflow in the acceptance list works end to end on a production build against the Firebase emulators, every test passes, the build is clean, and no known critical or high vulnerability remains in the code.

**The production system is not ready yet**, for reasons outside the code that only you can resolve:

1. Accounts with known passwords (`superadmin@gymos.com`, `owner@gymos.com`) may exist in production Firebase.
2. The new Firestore and Storage rules are not deployed, so the old permissive rules are still live.
3. Razorpay, e-mail delivery and SMS have never been exercised against the real services. Razorpay keys, `EMAIL_FROM`, `CRON_SECRET`, `FIREBASE_WEBHOOK_SECRET` and Twilio are not set.
4. Where member payments should settle is undecided (today they would land in BGM's Razorpay account).
5. The app has not been tried on real phones.

Do the steps in `BGM_DEPLOYMENT_CHECKLIST.md`. Once its staging section passes, the remaining risk is ordinary launch risk.

## Deliverables

| File | Contents |
|---|---|
| `BGM_ARCHITECTURE.md` | How the system is built: data model, flows, integrations, deployment |
| `BGM_PRODUCTION_AUDIT.md` | All 81 issues with file, root cause, severity, role, fix, test and status; feature status table |
| `BGM_BUG_FIX_REPORT.md` | Root causes and fixes by workflow; files and schema changed |
| `BGM_SECURITY_AUDIT.md` | Access-control model, findings, controls, residual risks |
| `BGM_TEST_REPORT.md` | Every suite, result and coverage; what was not tested |
| `BGM_DEPLOYMENT_CHECKLIST.md` | Ordered launch steps, environment variables, rollback |

## 1. Issues found

81 issues in two passes: 15 critical, 28 high, 26 medium, 12 low. Root cause of most of them: **the server trusted the browser** — an unsigned session cookie, and server actions that took ids, roles and amounts from the client while running with full database privileges. The second pass also found the framework version itself carried critical advisories, and that every e-mail would be rejected with the current production SMTP configuration.

## 2. Fixes implemented

76 fixed and tested; 3 fixed in the repository and waiting for deployment (rules ×2, Cloud Function); 2 open outside the code. See `BGM_BUG_FIX_REPORT.md` for the per-workflow table. Highlights:

* Verified Firebase session cookies; every Server Action guarded, enforced by a static test.
* Gym isolation through scoped document loading; trainers see only assigned members and no financial data.
* One upload path for profile photos, working for all four roles.
* Membership status from one rule; renew, suspend, reactivate and cancel.
* Transactional QR check-in; unique occupancy kept separate from workout demand; no calories.
* Server-side Razorpay amounts with signature and API verification; an idempotent webhook; UPI pending until the owner confirms.
* CSV and XLSX import with preview, validation and history.
* UID-based deletion with a retention policy.
* Real analytics; GymAI built only on the member's own data.
* Pass 2:
  * dependency upgrades (0 production vulnerabilities);
  * rate limiting;
  * a valid e-mail sender address;
  * correct plan usage counts;
  * notification audience queries;
  * trainer login detection and approval rules;
  * lint enforced in builds.

## 3. Files modified

`git diff --stat a1caf95`: 853 files, about 20,300 lines added and 30,000 removed. Most of the removals are committed build output, one-off database scripts and mock data. The main groups are listed in `BGM_BUG_FIX_REPORT.md`.

## 4. Database changes

No destructive migration. Readers accept the legacy field names. Changes:

| Change | Effect on existing data |
|---|---|
| `members.authUid` links a login to a member | Linked automatically on first sign-in by gym + e-mail |
| Canonical `members.schedule` + `noFixedSchedule` | The old `weeklySchedule` is still read |
| Member status = stored status + expiry date | Members past their expiry date show as **Expired** and cannot check in |
| `member_transactions` is the only member payment ledger | Old `revenue` / `revenue_logs` rows are no longer read |
| `users/{uid}` owner profile | Created on demand for existing owners |
| `gym_subscriptions.registrationFeePaid` | **Unset for existing gyms → the registration fee is charged on their next payment.** Set it to `true` for gyms that already paid |
| `import_batches`, `platform_announcements`, `gym_api_settings.secret_hash`, `rate_limits` | New, additive |
| `notifications.readBy`, `targetUid`, `targetMemberId`, `targetRole` index | Old notifications still display |

## 5. Tests

| Suite | Result |
|---|---|
| Lint, build, `npm audit --omit=dev` | Clean / succeeds / 0 vulnerabilities |
| Unit | 21 / 21 |
| Core end-to-end | 33 / 33 |
| Trainer | 20 / 20 |
| Razorpay webhook | 11 / 11 |
| Lifecycle, e-mail and Super Admin | 24 / 24 |
| Responsive | 446 checks, 0 problems |

**Failed: none.** No test was skipped or deleted. Details and the list of what was *not* tested are in `BGM_TEST_REPORT.md`.

## 6. External configuration required

| Item | Status |
|---|---|
| Razorpay | Code complete and tested with signed events. **No keys configured**; webhook not registered; never run live |
| E-mail | Tested end to end against a local SMTP server. Production has SMTP variables but **no `EMAIL_FROM`**; live delivery never checked. `support@gymos.app` must exist |
| SMS | Provider is **Twilio**. The earlier "missing API key" error was the Twilio variables not being set; the feature now names exactly which are missing. Indian numbers need **DLT** sender and template registration |
| GymAI | Rule-based; no language model is connected (none was in the original code) |
| Cron | Needs `CRON_SECRET` |
| Auth deletion | Needs the Cloud Function deployed and `FIREBASE_WEBHOOK_SECRET` |
| Vercel | Two projects are linked to the repo; `gym-os-3` has no variables; `gymos.app` is attached to neither |

## 7. Remaining blockers

**CRITICAL**
1. Check for and secure `superadmin@gymos.com` / `owner@gymos.com` in production Firebase Auth.

**HIGH**
2. Deploy Firestore rules, indexes (including the TTL) and Storage rules.
3. Set the missing environment variables (`EMAIL_FROM`, Razorpay ×3, `CRON_SECRET`, `FIREBASE_WEBHOOK_SECRET`).
4. Run a live Razorpay test-mode payment for both flows and register the webhook.
5. Decide member-payment settlement (Razorpay Route or per-gym keys).
6. Deploy the Auth-deletion Cloud Function.
7. Test on real iPhone and Android devices, including scanning a printed QR.

**MEDIUM**
8. Set `registrationFeePaid: true` for gyms that already paid.
9. Separate staging Firebase project (the preview now uses production Firebase).
10. Full Content-Security-Policy.
11. Legal review of the privacy, terms and refund pages.

**LOW**
12. Server-side revocation on sign-out (today the cookie is deleted on the device only).
13. Live views refresh by polling (15–30 s), not push.
14. Twilio DLT registration before using SMS in India.

## 8. Known limitations

* Member online payments are technically complete but collected into BGM's account.
* No invoice PDF download (the old button had no implementation and was removed).
* Biometric/turnstile endpoints exist and are authenticated but untested with hardware.
* Owners cannot create manual subscription requests (none could before either).
* Only Chromium was used for automated testing.

## 9. Rollback

Vercel → promote the previous production deployment. Re-deploy the old Firestore rules only together with the old app. No data migration needs undoing. Full table in `BGM_DEPLOYMENT_CHECKLIST.md`.

## Acceptance criteria

"Verified" = proven by an automated test on the emulators with a production build. "Needs live check" = code complete, depends on a service not reachable here.

| Criterion | Status |
|---|---|
| All four portals work | Verified |
| Authentication works | Verified (incl. reset and verification e-mail links) |
| Role permissions work | Verified + static guard test |
| Gym data isolation works | Verified |
| Profile uploads work for all roles | Verified for all four |
| Gym registration works | Verified |
| Member registration works | Verified |
| Membership management works | Verified (create, approve, renew, suspend, reactivate, cancel, expiry) |
| QR attendance works | Verified (QR image decoded); on 29 Dec 2026 the owner checked in on a real phone by scanning the live site's QR with the camera app |
| Attendance synchronization works | Verified (polling) |
| Live occupancy is accurate | Verified |
| Workout demand is accurate | Verified |
| Session completion works | Verified |
| Razorpay verification works | Verified with signed events; **needs live check** |
| Optional UPI works honestly | Verified |
| CSV/XLSX import works | Verified for both |
| User deletion works safely | Verified; trigger deployment pending |
| Email links work | Verified against a local mail server; **live delivery needs check** |
| SMS configuration is verified | **No** — provider and missing variables identified; no credentials |
| Notifications work | Verified |
| Analytics use real data | Verified against the database |
| No critical security vulnerabilities remain | In code: yes. In production: **not until rules are deployed and legacy accounts secured** |
| Mobile and desktop work | Verified in Chromium; real devices pending |
| No critical runtime errors | Verified |
| No broken routes | Verified |
| No dead buttons | Removed where found; not exhaustively proven |
| No fake success messages | Removed where found; e-mail and SMS report real outcomes |
| Production build succeeds | Verified |
| Critical user journeys pass testing | Verified on emulators |
| Production configuration is documented | Yes — `BGM_DEPLOYMENT_CHECKLIST.md` |
| Rollback plan is ready | Yes |
