# BGM on AWS — Security plan

Status: designed and coded in `infra/` and `db/`; checked by `infra/test/stack.test.mjs` (synthesized CloudFormation) and `db/tests/security.test.mjs` (a real PostgreSQL). **Not deployed.**

## Layers

| Layer | Control | Where | Tested |
|---|---|---|---|
| Edge | Amplify managed firewall + always-on DDoS protection; custom rules (rate limits, geo) on Pro | Amplify | no (needs AWS) |
| Sign-in | Cognito; server verifies tokens on every request; role and gym from the database | app + `infra` | trigger: yes (mocked) |
| Authorization | server checks role, gym, ownership before every action (unchanged from today) | app | existing e2e suites |
| Tenant isolation | PostgreSQL row-level security on every table, forced also for the table owner | `0002_security.sql` | **yes, 14 tests** |
| Live updates | per-channel rules: own gym only; owner-only channel; own notifications only; only the server publishes | `infra/appsync/` | yes, 4 tests |
| Network | database in isolated subnets: no internet gateway, no NAT, security group with no inbound rules; app uses the Data API over HTTPS + IAM | `infra` | yes |
| Encryption | one KMS key per stage (rotating) for database, S3, secrets, backups, alert topic; TLS required by the database (`rds.force_ssl`) and the bucket policy | `infra` | yes |
| Secrets | Secrets Manager only: database logins, cron secret, Firebase key (during migration). Nothing in env files or the repository | `infra` | yes |
| Files | private bucket, all public access blocked, presigned URLs valid 5 minutes, type and size checked before signing an upload | `infra` + app | bucket: yes |
| IAM | app role trusts only `amplifygen3.amazonaws.com` for this app in this account; specific actions on specific resources; **replaces the PowerUserAccess role Amplify creates by default** | `infra` | yes |
| History | app role cannot delete payments or the audit log, cannot update the audit log | `0002_security.sql` | yes |
| Backups | Aurora point-in-time restore (35 days production, 7 staging); AWS Backup daily (35 d) and monthly (8 years) | `infra` | synth only |
| Monitoring | alarms: database capacity and CPU, failing sign-in migration, failed daily job; cost budget alerts | `infra` | synth only |

## Rules carried over unchanged

- Never trust a client-sent user id, gym id, role, amount, payment status or subscription status. Everything comes from the session and the database.
- Razorpay: orders created on the server for amounts the server computes. A payment counts only after signature verification **and** a fetch from Razorpay. Webhooks are HMAC-verified and idempotent (`razorpay_payment_id unique` + `idempotency_keys`).
- UPI: a member's claim is `PENDING_VERIFICATION` until the owner confirms it; the database itself refuses a member-created `PAID` row.

## Things to do in the AWS account (not code)

1. Turn on MFA for the root user, then stop using it. Create an admin role for people (IAM Identity Center) and a separate deployment role for CDK.
2. Turn on CloudTrail (management events, all regions) and GuardDuty.
3. Turn on IAM Access Analyzer.
4. Set the Amplify environments to use `bgm-<stage>-amplify` in **Full** permission mode. In the default scoped mode Amplify would block the calls to RDS Data API, S3, Cognito and AppSync, because no first-party integration covers them. The role itself is narrow.
5. Restrict the Firebase web API key to the Identity Toolkit API while the migration trigger needs it. Delete the secret when Firebase is retired.

## Known limits

- RLS protects against application bugs, not against a stolen database login: whoever holds `bgm_app_login` can set any request context. The login exists only in Secrets Manager and is usable only through IAM-authorized Data API calls.
- `bgm_worker` bypasses RLS by design (webhooks and jobs work across gyms). Only server-side jobs may use it, never request handlers that act for a user.
- The Data API's TIMESTAMPTZ values come back in UTC. The app must keep converting to the gym's timezone, as it does today.
