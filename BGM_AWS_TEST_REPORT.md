# BGM on AWS — Test report

Date: 26 Dec 2026. Everything below ran in this repository's cloud workspace. **No test ran against real AWS services: no AWS account was available.** Where a real service is involved, the result says what stood in for it.

## What ran

| Suite | What it checks | Stand-in | Result |
|---|---|---|---|
| `db/tests/security.test.mjs` | Tenant isolation through row-level security, acting as each role through the app's database role | PostgreSQL 16.15 locally (Aurora will be 17.7) | **15/15** |
| ↳ owner | sees and changes only their gym, even when asking for another gym's rows by id | | pass |
| ↳ trainer | assigned members only; no payments | | pass |
| ↳ member | only themself, own payments and notifications; can create a UPI claim but **never a PAID payment** | | pass |
| ↳ history | the app cannot delete payments or the audit log | | pass |
| ↳ no context / nonsense context | sees nothing / refused | | pass |
| ↳ one live session per member | second open check-in refused | | pass |
| ↳ occupancy vs demand | 10 members choosing Chest + Shoulders, plus 1 finished: occupancy 10, Chest 10, Shoulders 10 | | pass |
| ↳ QR regeneration | old code stops resolving | | pass |
| ↳ trainer removal / member deletion | members unassigned, not deleted / payments kept | | pass |
| ↳ change log | every app write logged with its row; the app can't read the log | | pass |
| Mutation check | Loosening two policies in a scratch copy made **6 of the tests fail**, so they do detect leaks | same | as expected |
| `db/tests/apply.test.mjs` | Migration runner: SQL splitting for the Data API, apply one statement at a time, logins created, second run changes nothing | same | **2/2** |
| `infra/test/*.test.mjs` | Synthesized CloudFormation: database private, encrypted, no internet route, protected in production; bucket private, HTTPS-only, versioned; Cognito trigger set, browser can't write role/gym; app role narrow; key rotation; backups; server-only publishing. Sign-in migration logic; daily job; channel rules | CDK assertions; mocked Firebase and database calls; a stand-in for the AppSync runtime library | **16/16** |
| `cdk synth` staging / production | Both stacks build into CloudFormation | — | **ok** (62 / 61 resources) |
| Import rehearsal | Export from emulator data → import → validation → second import | Firebase emulators, PostgreSQL 16 | **ok**: all checks pass, money totals equal, idempotent (details in `BGM_AWS_DATA_MIGRATION.md`) |
| App unit tests (`npm test`) | Including the new maintenance switch | — | **27/27** |
| App end-to-end, after the middleware change | Core flows, Razorpay webhook, trainer, lifecycle | Production build on Firebase emulators | **33/33, 11/11, all trainer checks, 24/24** |
| Maintenance switch, live server | `/`, `/portal`, an API route and the webhook all answer 503 | `next start` with `MAINTENANCE_MODE=on` | **pass** |
| Lint | ESLint (next/core-web-vitals) over app, components, lib, actions, hooks, middleware | — | **clean** |

## Not tested, and why

| Item | Why | Where it gets tested |
|---|---|---|
| The app on Aurora, Cognito, S3 and AppSync | the app isn't ported yet | after each ported module, the same e2e suites against staging |
| Real Cognito → migration Lambda → Firebase sign-in | needs AWS | staging, one account per role |
| AppSync Events with Cognito claims in `ctx.identity.claims` | needs AWS; channel logic tested with a stand-in | staging (risk 12) |
| RDS Data API behaviour (UTC timestamps, 1 MiB limit) | needs AWS | staging |
| SES delivery, SMS (DLT) | needs AWS and registration | staging, then production |
| Razorpay against AWS | needs the ported app | staging, test mode |
| Collections the suites never write (`gym_api_settings`, `user_settings`, `subscription_requests`, `gym_feedback`, `sms_logs`, `gym_activity_logs`) | no test data | first import of a production copy into staging |
| Cost | estimate only | AWS Cost Explorer after a month on staging |
