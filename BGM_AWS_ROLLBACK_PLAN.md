# BGM on AWS — Cutover and rollback plan

**Rule: only one system accepts production writes at any moment.** Firebase/Vercel stays fully intact and switched off for writes, not deleted, until the stability period ends.

## Before the cutover (all on staging, no approval needed)

- [ ] App fully ported; all e2e suites pass against staging Aurora/Cognito/S3/AppSync
- [ ] Full rehearsal on a fresh copy of production data: export → import → validation report reviewed
- [ ] Timed rehearsal of the cutover steps below; target freeze window under 30 minutes
- [ ] One test account per role signed in through the migration trigger
- [ ] Razorpay test-mode payment for both flows; a webhook received and processed once
- [ ] SES out of sandbox; DKIM verified; a reset e-mail received
- [ ] DNS TTL for gymos.app lowered to 300 s at least a day before
- [ ] Alerts e-mail confirmed; dashboards checked
- [ ] Founder's written go-ahead with date and time (low-traffic window, e.g. 23:00 IST)

## Cutover (production; founder approval required)

| T | Step | Check |
|---|---|---|
| −15 min | Banner: "BGM will be unavailable for 30 minutes from 23:00" | — |
| 0 | **Freeze Firebase**: set Vercel `MAINTENANCE_MODE=on` and redeploy. Every page and API answers 503 (built in `middleware.js`; tested). The server uses the Admin SDK, which ignores Firestore rules, so the switch is the freeze | `curl -X POST https://gymos.app/api/webhooks/razorpay` → 503 |
| +2 | Firestore managed export to a dated backup bucket | export finished |
| +5 | `export-firebase.mjs` → `import-to-postgres.mjs` into **production** Aurora | report `ok: true`; money checks equal |
| +15 | `aws s3 sync` of Storage; object counts equal | counts |
| +20 | Point gymos.app DNS at Amplify (records from the deployment guide) | `https://gymos.app` serves the AWS build; certificate valid |
| +22 | Sign in with one account per role; one QR check-in and completion; one owner screen live update | all pass |
| +25 | Remove the banner; announce "BGM is back" | — |
| +25 → +72 h | Watch: sign-in migration errors, 5xx rate, database capacity, webhook failures, e-mail bounces, cost | alarms quiet |

Razorpay webhooks keep the same URL (`https://gymos.app/api/…`), so they move with DNS. During the freeze Razorpay retries any failed webhook for up to 24 hours.

## Rollback

**Decision rule:** roll back if sign-in fails for more than 5% of attempts, check-in fails, payments fail, or data is wrong, and it can't be fixed within 1 hour.

### During the cutover (before the banner is removed)

No user has written to AWS yet.

1. Point DNS back to Vercel.
2. Set `MAINTENANCE_MODE=off` on Vercel and redeploy.
3. Done: Firebase is exactly as it was.

### After AWS has taken writes

1. **Freeze AWS**: `MAINTENANCE_MODE=on` on Amplify, then redeploy.
2. Export what changed on AWS since the cutover. Every insert, update and delete is in `bgm.change_log` with the full row (migration `0004`, tested):
   ```sql
   select table_name, op, row_data from bgm.change_log where at > '<cutover time>' order by id
   ```
3. Write those rows back to Firestore with a reverse script (**not written yet**: build and test it before cutover). New Cognito-only users (registered after cutover) also need creating in Firebase Auth. They will have to reset their password there.
4. Point DNS back to Vercel; unfreeze Firebase.
5. Keep AWS frozen, investigate, rehearse again.

Payments made on AWS go to the same Razorpay account and are also listed in the Razorpay dashboard, so no payment can be lost, only not yet recorded.

### Infrastructure rollback

- Database: point-in-time restore of Aurora to any second in the last 35 days (production), or an AWS Backup recovery point.
- Files: S3 versioning keeps every older version for 30 days.
- Code: redeploy the previous Amplify build (console → Deployments → Redeploy).
- CDK changes: `cdk deploy` the previous commit. The database, bucket and user pool are `RETAIN` in production, so they are never deleted by a stack change.

## After the stability period (founder approval)

Suggested: 30 days without a rollback-worthy incident.

1. Keep Firebase Auth running for the sign-in migration for another 60–90 days.
2. Then create the remaining users in Cognito without a password and e-mail them.
3. Turn off Vercel. Keep the last Firestore export and Storage copy for the retention period.
4. Only then consider deleting the Firebase project, and only after a final export is verified.
