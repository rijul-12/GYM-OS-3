# BGM — Deployment Checklist

Follow in order. Nothing here has been done for you except where marked ✅. Never print secret values in logs or chat while doing this.

## 0. Before anything

- [x] ✅ (28 Dec 2026, owner confirmed both deleted) **Secure the legacy accounts.** In Firebase console → Authentication, search for `superadmin@gymos.com` and `owner@gymos.com`. Old scripts created them with the passwords `admin123` / `123456`. Delete them, or set strong passwords and revoke their sessions.
- [x] ✅ (28 Dec 2026, a new owner-controlled account was given the claim through the Identity Toolkit API in Cloud Shell; sign-in to /super-admin confirmed) **Confirm a real Super Admin exists** with the custom claim `role: super_admin` and a strong password. The app has no screen that creates one (by design).
- [ ] **Back up Firestore**: `gcloud firestore export gs://<your-backup-bucket>/pre-bgm-$(date +%F)`. Keep the export path; it is the data rollback.
- [x] ✅ Merged through rijul-12/GYM-OS-3#1 on 27 Dec 2026.

## 1. Vercel project

State found on the Vercel account (via its API):

* Two projects are linked to this repository: `gym-os-main` (has the Firebase and SMTP variables) and `gym-os-3` (**no variables at all** — its deployments cannot sign anyone in). Decide which one is production and delete or disconnect the other.
* **Neither project has `gymos.app` attached.** If gymos.app is live, it is served from somewhere else; find out before switching DNS.
* ✅ On `gym-os-main`, the Firebase and SMTP variables were enabled for **Preview** as well as Production, and the branch preview was redeployed. Values were not viewed or changed.

Set these on the production project (names only; values come from you):

| Variable | Status on `gym-os-main` | Needed for |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_*` (API key, auth domain, project id, storage bucket, app id) | Present | Sign-in, uploads |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Present | All server data access |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Present | E-mail |
| `EMAIL_FROM` | **Missing** | Sender address, e.g. `BGM <no-reply@gymos.app>` — must be an address your SMTP provider allows |
| `APP_URL` | Check | `https://gymos.app` (default in production if unset) |
| `SUPPORT_EMAIL` | Check | Defaults to `support@gymos.app`; make sure the mailbox exists |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Not needed (optional fallback) | Gyms paying BGM (subscription). BGM's keys are entered in **Super Admin → Settings → Subscription payments** and stored encrypted; these variables are used only when nothing is saved there. Webhook URL: `/api/webhooks/razorpay` |
| `PAYMENT_KEYS_SECRET` | **Missing** | Members paying their gym through the gym's own Razorpay. Each gym sets its own webhook: `/api/webhooks/razorpay/gym/<gymId>` (shown in Settings → Member payments) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID` or `TWILIO_PHONE_NUMBER` | **Missing** | Off-peak SMS (optional) |
| `CRON_SECRET` | **Missing** | Daily reminders, auto check-out, subscription expiry |
| `FIREBASE_WEBHOOK_SECRET` | **Missing** | Auth-deletion cleanup |

Generate the two secrets with `openssl rand -hex 32`.

## 2. Staging first

- [ ] Create a separate Firebase project for staging (the preview currently points at the **production** Firebase project, so anything registered on it is real data).
- [ ] Point the Vercel Preview variables at the staging project.
- [ ] Deploy rules and indexes to staging (step 3 with `--project <staging>`).
- [ ] On real phones (iPhone and Android): register a gym, add a member, scan the printed QR with the camera app, check in, complete the session, upload a photo, reset a password.
  - ✅ 29 Dec 2026, on the live AWS site (`gym-os-3.amplify.app`): the owner signed up a member on their own phone, approved them, scanned the gym QR with the phone camera and checked in; the owner reported it worked. Not yet done: a second phone OS, photo upload from a phone.
- [ ] Razorpay **test mode**: one gym subscription payment and one member payment; confirm the webhook marks both paid; refund one.
- [ ] Send a password-reset e-mail and confirm it arrives from `EMAIL_FROM` with a gymos.app link.
- [ ] Super Admin → System Health shows no red items.

## 3. Firebase (production)

**Status, 28–29 Dec 2026 (project `gymos-45d11`), done by the owner from the console:**
the deny-all Firestore and Storage rules below were pasted and published in the Firebase console;
the 16 composite indexes were created with `gcloud firestore indexes composite create` in Cloud Shell.
Still open: the `rate_limits.expireAt` TTL policy and the auth-deletion function.

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage --project <prod-project-id>
```

- [ ] Before this, confirm nothing else you run (another app, a script) reads Firestore from a browser — the new rules deny all client access.
- [ ] Wait until the indexes show **Enabled** in the console.
- [ ] The TTL policy on `rate_limits.expireAt` is part of `firestore.indexes.json`; confirm it appears under Firestore → TTL.
- [ ] Auth-deletion function (Blaze plan): `firebase functions:secrets:set BGM_WEBHOOK_SECRET` with the same value as `FIREBASE_WEBHOOK_SECRET` in Vercel (set `BGM_APP_URL` only if the app is not on `https://gymos.app`), then `firebase deploy --only functions --project <prod-project-id>`.

## 4. Data preparation

- [ ] For gyms that already paid the one-time registration fee, set `gym_subscriptions/<gymId>.registrationFeePaid = true`; otherwise the fee is added to their next payment.
- [ ] Members with a past `expiryDate` will show as **Expired** and cannot check in — expected, but tell gyms.

## 5. Release

- [ ] Merge to `main` → Vercel production build.
- [ ] Razorpay dashboard: webhook `https://gymos.app/api/webhooks/razorpay` with `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`.
- [ ] Vercel cron (`vercel.json`) runs `/api/cron/subscriptions` daily at 01:30 UTC; confirm the first run returns 200 in the Vercel logs.
- [ ] Tell users: everyone has to sign in again once (session format changed); self-registered members now wait for owner approval.

## 6. After release

- [ ] Super Admin → System Health: clear every red item.
- [ ] Watch Vercel function logs for 24 hours for 5xx errors.
- [ ] Do one real check-in and one real payment.

## Rollback

| What | How | Notes |
|---|---|---|
| App | Vercel → Deployments → previous production deployment → **Promote** (instant) | New documents contain extra fields the old code ignores |
| Firestore rules | Re-deploy the previous `firestore.rules` from `a1caf95` | Only together with rolling back the app — the old app needs the old permissive rules, the new app does not need any |
| Indexes | Leave in place | Extra indexes are harmless |
| Cloud Function | `firebase functions:delete onAuthUserDeleted` | Deletion cleanup stops; nothing else depends on it |
| Data | Import the step-0 export | Only if data was damaged; overwrites changes made since |
| Environment variables | Remove the new ones | Unused by the old app |

No migration in this release rewrites or deletes existing data, so rolling back the app does not require a data restore.

## Privacy Mode (owner dashboard)

- Owners switch modes from the eye button in the header: Normal, Presentation (hides money and business growth) or Strict (also hides phone numbers, e-mails and personal details). Settings → Privacy chooses what each mode hides, the automatic end time (15 min – 2 h, default 1 h) and an optional 4–6 digit Privacy PIN for Exit.
- Hidden values are removed on the server before a page is sent (pages, page data, action answers, notifications). The mode is a signed, httpOnly cookie (`bgm_view`) tied to the owner's uid and gym, signed with a key derived from `PAYMENT_KEYS_SECRET`. It is deleted on sign-out and on every new sign-in.
- While it is on: payment screens, receipts and payment settings show "Hidden in Presentation Mode"; recording, verifying or renewing payments is blocked; edits never write back hidden fields.
- No new AWS settings are needed. Tested by `tests/e2e/privacy.mjs`.
