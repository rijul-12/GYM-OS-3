# BGM — AWS migration: final report for this phase

Date: 26 Dec 2026. Branch `claude/bgm-production-readiness-kzs130`.

## Verdict

**The migration is designed, its foundations are built and tested, and it is not complete.**
- Phases 1–2 (audit, architecture, risks) are done.
- Phase 3 (infrastructure) and Phase 5 (database) are written as code and tested locally, but **not deployed**: no AWS account was available to this work.
- Phase 7 (data migration) is written and rehearsed on test data.
- Phases 4, 6, 8 and 9 (moving the app's code onto the new services) have not started.

BGM in production still runs exactly as before, on Vercel and Firebase. Nothing in Firebase was changed or deleted. No DNS was touched.

## What was built

| Area | Files | State |
|---|---|---|
| Architecture, service choices, region check | `BGM_AWS_ARCHITECTURE.md` | done |
| Relational schema (29 tables incl. the change log), RLS (55 policies), indexes for all 16 Firestore indexes, change log | `db/migrations/0001`–`0004` | tested, 17/17 |
| Migration runner (Data API or `pg`, checksums, logins from Secrets Manager) | `db/apply-migrations.mjs` | tested |
| Firebase export (read-only) and import with validation and rollback | `migration/aws/export-firebase.mjs`, `import-to-postgres.mjs` | rehearsed on test data, idempotent |
| AWS infrastructure for staging and production | `infra/` (CDK): Aurora Serverless v2 + Data API, Cognito with password-keeping migration, S3, AppSync Events, SES, scheduler, backups, alarms, budget, least-privilege app role | synth ok, 16/16 assertions; not deployed |
| Sign-in migration Lambda, daily-job Lambda, live-update channel rules | `infra/lambda/*`, `infra/appsync/*` | unit-tested with mocks |
| Write freeze for cutover and rollback | `middleware.js` (`MAINTENANCE_MODE=on`) | unit-tested and checked on a live server; all e2e suites still pass |
| Cost model | `migration/aws/cost-model.mjs`, `BGM_AWS_COST_ESTIMATE.md` | Mumbai prices, 26 Dec 2026 |
| Plans | `BGM_AWS_AUTH_MIGRATION.md`, `BGM_AWS_DATA_MIGRATION.md`, `BGM_AWS_SECURITY_PLAN.md`, `BGM_AWS_REALTIME_ARCHITECTURE.md`, `BGM_AWS_MIGRATION_RISKS.md`, `BGM_AWS_DEPLOYMENT_GUIDE.md`, `BGM_AWS_ROLLBACK_PLAN.md`, `BGM_AWS_TEST_REPORT.md` | done |

A correction: `BGM_AWS_AMPLIFY_MIGRATION.md` said earlier that no screen polls the server. Eight do. It's corrected, and it changes the hosting cost (see the cost estimate).

## Main decisions made, with reasons

- **Keep the Next.js server code as the backend.** No API Gateway or per-feature Lambdas: all business logic already runs server-side behind session checks, so only the services it calls change.
- **Aurora through the RDS Data API.** The app needs no VPC, NAT gateway or RDS Proxy (saves about $45/month and many parts).
- **Cognito with the user-migration trigger.** Every user keeps their password. Firebase hashes can't be imported into Cognito; this avoids the problem instead.
- **AppSync Events instead of polling.** It's about $1/month and removes most of the site requests that would otherwise exhaust the Amplify plan.
- **Not used:**
  - SQS (no job needs it yet).
  - A separate WAF (Amplify includes one).
  - Bedrock (GymAI uses no AI model).
  - CloudFront for files (presigned URLs suffice).
  - X-Ray.

## Remaining work, in order

| # | Work | Severity | Needs |
|---|---|---|---|
| 1 | AWS account(s); deploy staging (deployment guide §1–6) | CRITICAL (blocks all else) | founder: account access |
| 2 | Port the app: a data layer over the Data API replacing 406 Firestore calls in 40 files, module by module, e2e suites after each | CRITICAL | engineering; staging |
| 3 | Port sign-in to Cognito (registration, invitations, reset, verification, sign-out, deletion) | CRITICAL | staging |
| 4 | Port uploads to S3 presigned URLs; profile photo path unchanged | HIGH | staging |
| 5 | Replace the eight polling screens with AppSync Events; verify claims reach the channel rules | HIGH | staging |
| 6 | Data API mode for the import script (Aurora has no public endpoint) | HIGH | — |
| 7 | Reverse-sync script (AWS change log → Firestore) for rollback after writes; rehearse it | HIGH | staging |
| 8 | SES production access, DKIM on gymos.app; DLT registration for SMS | MEDIUM | founder: DNS, business documents |
| 9 | Import a production copy into staging; review the report | HIGH | founder approval |
| 10 | Timed cutover rehearsal; then cutover | — | **founder approval** |

## Decisions for the founder

Listed in `BGM_AWS_MIGRATION_RISKS.md`:
- Cognito (keeps passwords) or the Amplify built-in backend (everyone resets their password).
- Standby database.
- Separate AWS accounts.
- SMS provider during DLT registration.
- Stability period.
- Amplify plan.

## Honest cost note

At today's size AWS costs more than the current setup. The estimate is about **$90/month for 10 gyms**, mostly Aurora's always-on minimum (about $66). It rises to about $274 for 100 gyms and $741 for 500.
