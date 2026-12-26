# BGM on AWS — Migration risks

Ordered by severity. Each has an owner action or a control already built.

| # | Risk | Severity | Likelihood | Control |
|---|---|---|---|---|
| 1 | **The app itself is not ported yet.** 406 Firestore call sites in 40 files, sign-in, uploads and live screens must be rewritten to the new services. A missed call or a changed query changes behaviour silently | CRITICAL | certain (it's the remaining work) | Port one module at a time behind a single data layer. Run the existing e2e suites (now 150+ checks) against Aurora after each module. RLS blocks cross-gym leaks even if a filter is forgotten |
| 2 | **Split-brain**: Firebase and AWS both accepting writes | CRITICAL | low if followed | Never run both as production. Cutover is: freeze Firebase writes (maintenance page), final export/import, switch, unfreeze on AWS. Rollback copies AWS writes back before Firebase reopens (`BGM_AWS_ROLLBACK_PLAN.md`) |
| 3 | Users locked out at first AWS sign-in | HIGH | medium | Migration trigger keeps passwords; same error for all failures; "Forgot password" also migrates; alarm on trigger errors; test one account per role on staging first |
| 4 | Production data has shapes the test data didn't | HIGH | high | Import never guesses silently: every fix is in the report and the whole import rolls back on any failed check. First run on a copy in staging, reviewed by the founder |
| 5 | Payment history lost or doubled | HIGH | low | Money totals per gym and status are compared source vs target before commit; payment ids unique; app role cannot delete payments |
| 6 | Razorpay webhooks still pointing at the old site | HIGH | medium | Webhook URL moves with the domain (gymos.app). Change it in Razorpay only if the path changes. Webhooks retried by Razorpay are idempotent |
| 7 | QR attendance breaks | HIGH | low | QR codes contain the gym id/code, which don't change. Check-in is the first flow ported and the first tested; the unique index stops duplicate live sessions |
| 8 | Indian SMS undeliverable on AWS | MEDIUM | high until registered | SMS needs DLT registration (entity, sender ID, templates) and an AWS origination registration before any message is sent. Keep Twilio until done; SMS stays optional |
| 9 | SES stuck in sandbox (only verified recipients) | MEDIUM | high at first | Request production access early. It needs a working site and a bounce/complaint process (configuration set already created) |
| 10 | Aurora cost higher than Firebase at today's size | MEDIUM | certain | About $66/month minimum. Shown in the cost estimate. Alternative: the Amplify built-in database, with password resets |
| 11 | Data API limits | MEDIUM | medium | 1 MiB per response: paginate lists. No arrays of UUIDs (ids are text here). Timestamps returned in UTC: keep converting to the gym timezone |
| 12 | Live updates rely on Cognito ID-token claims in AppSync | MEDIUM | medium | Verify on staging that `custom:gym_id`/`custom:role` arrive in `ctx.identity.claims`. If not, use a Lambda authorizer that reads them from the database |
| 13 | Amplify plan allowance runs out and the site stops | MEDIUM | medium | Push updates instead of polling; overage on with a spending cap; budget alerts |
| 14 | Users who never sign in during the transition | LOW | certain | They are created without a password before Firebase closes and use "Forgot password"; e-mail them first |
| 15 | Data residency | LOW | — | Everything lives in Mumbai. Exception: if Bedrock is ever used with cross-region inference, prompts can be processed elsewhere; don't enable it for member data |
| 16 | Infrastructure drift from console edits | LOW | medium | All resources in `infra/`; run `cdk diff` before deploys; termination protection on the production stack |

## Decisions needed from the founder

1. **Cognito with password-keeping migration** (recommended), or the Amplify built-in backend with a one-time password reset for everyone.
2. **Standby database** in production (+$66/month for about 30 s failover instead of about 10 minutes).
3. **AWS accounts**: separate staging and production accounts (recommended) or one account with two stacks.
4. **SMS provider** during DLT registration: keep Twilio, or wait for AWS End User Messaging.
5. **Stability period** before Firebase and Vercel are retired (suggested: 30 days with no rollback-worthy incident, then 90 days read-only for sign-in migration).
6. **The Amplify plan** for production (still open from the hosting round).
