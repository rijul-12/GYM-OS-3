# BGM — Test Report

All results below are from the final state of branch `claude/bgm-production-readiness-kzs130`, using a **production build** (`next build` + `next start`) against the **Firebase emulators** (Auth, Firestore, Storage; project `demo-bgm`) in headless Chromium. Nothing was run against the real Firebase project, live Razorpay, a real e-mail provider or Twilio.

## Results

| Check | Command | Result |
|---|---|---|
| Lint | `npx next lint` (also runs inside every build now) | No warnings or errors |
| Production build | `npx next build` | Succeeds |
| Dependency audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Unit tests | `npm test` | **21 / 21 pass** |
| Core end-to-end | `node tests/e2e/run.mjs` | **33 / 33 pass** |
| Trainer and revocation | `node tests/e2e/trainer.mjs` | **20 / 20 pass** (run 4 times in a row on the final build: all clean) |
| Razorpay webhook | `node tests/e2e/webhook.mjs` | **11 / 11 pass** |
| Lifecycle, e-mail, Super Admin | `node tests/e2e/lifecycle.mjs` | **24 / 24 pass** |
| Responsive | `node tests/e2e/responsive.mjs` | **446 checks, 0 problems, 0 page errors** |
| 20-device matrix | `node tests/e2e/devices.mjs` | **20/20 personas, 35/35 steps, 112 page checks clean** — see `BGM_DEVICE_TEST_REPORT.md` |

**Failed tests: none on the final build.** No tests were removed or skipped. Two test-only changes were made, both making a check wait for something real rather than racing it: the responsive suite now clicks the *visible* menu button (the production build briefly keeps the previous page hidden in the DOM), and the trainer suite waits up to 15 s for the redirect after a trainer is removed (the redirect arrives in the streamed response).

During the run one investigation is worth recording: the trainer suite intermittently failed with a React error. The cause was the test environment, not the app: a server process from an earlier build was still bound to the port and served pages whose script chunks no longer matched the new build. After stopping it and starting the server from the final build, the suite passed four consecutive times.

## What the suites cover

**Unit (`tests/unit`)**

* Membership status from stored status + expiry date in the gym's timezone; dues arithmetic; schedules with several muscle groups per day and "No Fixed Schedule"; occupancy vs. demand (10 members on Chest + Shoulders → occupancy 10, Chest 10, Shoulders 10); phone parsing; import validation.
* E-mail sender address fallback and HTML escaping.
* **Authorisation guard test**: every exported Server Action must call a guard, and none may take `gymId`, `uid`, `role` or `userId` from the client (listed exceptions with reasons).

**Core (`run.mjs`)** — registration, sign-in/out, session persistence, forged cookie rejected, gym isolation, role isolation, duplicate gym and member rejected, nothing written before confirmation, member review and approval, QR check-in with schedule confirmation, duplicate check-in prevented, expired and pending members refused, live occupancy and demand, Complete Session without reload and idempotent, UPI pending until owner confirms, partial dues, owner and member photo upload/replace/persistence, QR regeneration invalidates the old code, CSV import, deletion with ledger retention, deletion webhook idempotent, cron secret, no browser console errors.

**Trainer (`trainer.mjs`)** — invitation link does not change data, invite pre-fills registration, login linked to the invited record, no duplicate record, claims scoped to the gym, trainer sees only assigned members and no financial fields, trainer kept out of owner/member/Super Admin routes, schedule edit written to the member's canonical schedule and member notified, removing a trainer keeps and unassigns members, deletes the login and ends the session, member whose record vanished gets a clear message on every portal page, suspending a gym ends the owner's session.

**Webhook (`webhook.mjs`)** — signed Razorpay events for both payment flows, bad signature, replay/idempotency, amount mismatch, failed payment, refund.

**Lifecycle (`lifecycle.mjs`)** — expired member cannot check in; renewal with dues carried forward; duplicate renewal rejected; two tabs checking in at the same moment create one row; suspend/reactivate; offline check-in shows an error and the retry succeeds; cancel; QR image decodes to `https://<app>/checkin/<gym>`; XLSX import with real Excel date cells; trainer and Super Admin photo upload; owner notification badge and mark-all-read; analytics revenue and member totals equal the database; GymAI visit count is the member's own; Super Admin approves a pending gym, extends a trial (audited), suspends a gym (owner locked out), changes pricing, sends an announcement to one gym only; e-mail through a local SMTP server: welcome + verification link verifies the account, reset link sets a new password, reset rate limit, member and trainer invitation links pre-fill registration, no `vercel.app` links; member self-deletion.

**Responsive (`responsive.mjs`)** — every route of all four portals and the public pages at 320, 360, 375, 390, 393, 414, 430 and 768 px: no horizontal overflow, sign-out reachable in the menu at every width, no error screens, no page errors.

## Not tested (and why)

| Area | Reason |
|---|---|
| Real Firebase project, deployed rules and indexes | No production credentials in this environment; rules are deny-all and the app never uses client Firestore |
| Live Razorpay checkout, capture, settlement | No Razorpay keys |
| Delivery through the real e-mail provider | Tested against a local SMTP server only |
| Twilio SMS | No credentials; DLT registration required in India |
| Physical phone camera scanning the printed QR | The QR image was decoded in the test; a real phone was not available |
| Safari / iOS, Firefox | Only Chromium is installed here |
| Biometric / turnstile hardware | No device |
| Load testing | Concurrency covered only for double submit and two simultaneous check-ins |

## How to run the suites

```bash
npm ci
```

```bash
npx firebase-tools@15.36.0 emulators:start --only auth,firestore,storage --project demo-bgm
```

(firebase-tools 15 works with Java 21; version 16 requires Java 25.) In a second terminal:

```bash
set -a; . tests/e2e/emulator.env; set +a; npx next build && npx next start -p 3100
```

In a third terminal, load the same variables and run `npm test`, then each `node tests/e2e/<suite>.mjs`.
