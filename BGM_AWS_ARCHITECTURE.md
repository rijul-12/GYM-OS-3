# BGM on AWS — Target architecture

Status (26 Dec 2026): **designed, coded as infrastructure, and tested locally. Nothing is deployed to AWS** (no AWS account was available). The web app still runs on Firebase; moving its code to these services is the remaining work (see `BGM_FINAL_MIGRATION_REPORT.md`).

Region: **Asia Pacific (Mumbai), ap-south-1**. Every service below is available there (checked in AWS documentation and the AWS price list on 26 Dec 2026; see the table at the end).

## 1. What BGM is today (measured, not assumed)

| Part | Today | Size |
|---|---|---|
| Web app | Next.js 15.5 App Router, React 18. All business logic in **server actions** (`actions/`, `lib/server/`) | 248 source files |
| Database | Cloud Firestore through the Admin SDK, server side only | 23 collections, no subcollections, **406 call sites** in 40 files, 31 transactions/batches |
| Sign-in | Firebase Auth in the browser → server-verified session cookie `gymos_session` | 4 roles in custom claims |
| Files | Firebase Storage, profile photos only (`profilePhotos/<uid>/…`) | 1 code path |
| "Real-time" | **None.** Screens re-fetch from the server every 15–30 s (`useLiveRefresh` on 8 screens) | — |
| Jobs | Vercel Cron → `/api/cron/subscriptions` daily; a Firebase Cloud Function cleans up when an Auth user is deleted | 2 |
| E-mail / SMS | SMTP (nodemailer) or Resend / Twilio | — |
| AI | "GymAI" is **rule-based**: it computes insights from the member's own attendance. No AI provider is called | — |

The browser never reads Firestore directly; every read and write goes through server code that checks the session. This makes the move much smaller than "rewrite the backend": the server code stays, and what it calls changes.

## 2. Target

```
                     gymos.app  (Amplify custom domain, ACM certificate)
                          │
             ┌────────────▼─────────────┐
 Browser ───►│  AWS Amplify (new)       │  managed firewall + DDoS protection included
             │  Next.js: pages, server  │
             │  actions, API routes     │── runs as IAM role bgm-<stage>-amplify (least privilege)
             └──┬──────┬──────┬──────┬──┘
                │      │      │      │
   RDS Data API │      │      │      │ SES / End User Messaging SMS
     (HTTPS+IAM)│      │      │      └──────────────► e-mail, SMS (DLT)
                ▼      │      │
   Aurora PostgreSQL   │      │ AppSync Events (publish: IAM)
   Serverless v2 17.7  │      ▼
   private subnets,    │   /gym/<id>/live, /gym/<id>/owner, /user/<sub>/notifications
   no internet route   │      ▲ WebSocket (subscribe: Cognito token, per-channel rules)
   RLS per gym         │      │
                       │   Browser
          S3 (private, KMS) ◄── presigned PUT/GET (5 min) ── Browser
                       │
              Cognito user pool (Lite) ── user-migration Lambda ──► Firebase Auth (password check, first sign-in only)

   EventBridge Scheduler ─► Lambda "daily job" ─► https://gymos.app/api/cron/subscriptions
   AWS Backup (daily; monthly × 8 years in production) · CloudWatch alarms → SNS e-mail · AWS Budgets
   All of it: infra/ (AWS CDK), one stack per stage
```

## 3. Every service, and why it is there

| Service | Replaces | Why this one | Considered and not chosen |
|---|---|---|---|
| **AWS Amplify (new)** | Vercel | Already prepared and tested (`amplify.jsonc`); runs Next.js server code with an IAM role; managed firewall included | Classic Amplify Hosting (no streaming, no runtime secrets) |
| **Amazon Aurora PostgreSQL Serverless v2** with **RDS Data API** | Firestore | Relational data with transactions, foreign keys and RLS; scales to 0 in staging; **Data API = HTTPS + IAM, so the app needs no VPC, no NAT gateway, no connection pool** | RDS Proxy + VPC Lambdas (≈ $45/month NAT + proxy, more parts); Amplify's built-in Postgres backend (see §5) |
| **Amazon Cognito (Lite plan)** | Firebase Auth | **User-migration trigger keeps every existing password** (§4); free up to 10,000 monthly active users | Amplify backend auth (passwords cannot be imported: every user would have to reset); Cognito Essentials (2.7× the price, extras BGM doesn't use) |
| **Amazon S3** (private, KMS, versioned) | Firebase Storage | Presigned URLs; nothing is public | CloudFront in front of S3: not needed — photos are small and served with short-lived presigned URLs |
| **AWS AppSync Events** | 15–30 s polling | Push over WebSocket; per-channel authorization in code; ≈ $1 per million operations | AppSync GraphQL subscriptions (needs a schema for no benefit); API Gateway WebSockets (connection bookkeeping in a database) |
| **Amazon SES** | SMTP/Resend | Same region, DKIM on gymos.app, bounce suppression | — |
| **AWS End User Messaging SMS** | Twilio | Same account and billing; supports Indian DLT Entity/Template IDs | Keeping Twilio is acceptable: both need the same DLT registration |
| **EventBridge Scheduler + Lambda** | Vercel Cron | Calls the existing job endpoint and waits up to 80 s (EventBridge API destinations give up after 5 s) | GitHub Actions schedule (kept as a fallback, off) |
| **Lambda** (2 functions only) | Cloud Function | User migration; daily job | One Lambda per feature (more to run, no benefit while server actions work) |
| **KMS** (one key per stage, rotating) | — | Encrypts database, files, secrets, backups | — |
| **Secrets Manager** | Vercel env vars for secrets | Database logins, cron secret, Firebase key during migration; read by IAM role, never in env files | SSM Parameter Store (fine too; Secrets Manager integrates with RDS rotation) |
| **CloudWatch + SNS + AWS Budgets** | — | Alarms on database capacity, failing jobs, failing sign-in migration; monthly cost alerts at 50/80/100% | X-Ray: not now — few hops; revisit if latency needs tracing |
| **AWS Backup** | — | Daily backups (35 days); monthly kept 8 years for financial records | — |
| **AWS CDK** (`infra/`) | console clicks | One language with the app (JavaScript); tested with assertions; `cdk diff` before every change | Terraform (equally good; CDK chosen to keep one toolchain) |
| **Amazon SQS** | — | **Not created yet.** Imports and account deletion run inside server actions today and fit in Amplify's 60 s limit for normal gym sizes. Add SQS + a worker when an import needs more than ~5,000 rows | — |
| **AWS WAF** | — | **Not created.** The new Amplify includes a managed firewall; Pro/Pro Plus add custom rules such as rate limits | Separate WAF web ACL (would duplicate the included one) |
| **Amazon Bedrock** | — | **Not used.** GymAI calls no AI model today, so there is nothing to migrate. Bedrock runs in Mumbai if an AI feature is added later; it must then receive only the requesting member's own data | — |
| **Route 53** | — | Optional: only if DNS for gymos.app moves to AWS (simplest certificate validation) | — |

## 4. Sign-in without making users reset passwords

Firebase never exports password hashes in a form Cognito can import (Cognito accepts no hashes at all). Cognito's **user-migration trigger** solves this: the first time a user signs in on AWS, Cognito doesn't know them, so it calls `infra/lambda/cognito-migrate`. The function checks the e-mail and password **against Firebase once**. If they match, it reads the role and gym from the database and tells Cognito to create the user with that same password. From then on Firebase is not involved. Users who forgot their password go through the same function in the reset flow. Details and limits: `BGM_AWS_AUTH_MIGRATION.md`.

## 5. The alternative that was considered seriously

The new Amplify can also provide **its own backend**: a serverless PostgreSQL 17 database, sign-in (managed Better Auth), a data API with RLS, backups, all billed inside the Amplify plan. It would mean fewer AWS resources to run. It was not chosen because:
1. **Every user would have to reset their password** — the docs state passwords never move between sign-in services and hashes are not accepted. For gym members this is the largest migration risk.
2. Its database capacity is capped by the plan (4 units on Pro, 16 on Pro Plus) and a backend **pauses** when a plan allowance or storage limit is reached.
3. Real-time and files still need AppSync and S3.

If the founder accepts a one-time password reset for everyone, this option is cheaper at small scale (no ≈ $66/month Aurora minimum). It is a business decision; the database schema and RLS work in this repository would carry over, since both are PostgreSQL.

## 6. Environments

- `staging` and `production` are separate CDK stacks (`-c stage=…`), **ideally in separate AWS accounts** (set `account` in `infra/config.mjs`).
- Staging's database pauses when idle (≈ 15 s to wake). Production never pauses (0.5 unit minimum).
- Amplify's `preview` environment uses staging; `production` uses production. Each gets its own variables.

## 7. Service availability in Mumbai (checked 26 Dec 2026)

| Service / feature | Source | Mumbai |
|---|---|---|
| Aurora PostgreSQL Serverless v2 | Aurora user guide, region table | ✅ (PostgreSQL 18.3+, 17.4+, 16.1+) |
| RDS Data API for Aurora PostgreSQL | Aurora user guide, Data API region table | ✅ same versions |
| Scale to 0 ACU (auto-pause) | Aurora user guide | ✅ (resume ≈ 15 s, up to 30 s+ after long idle) |
| Cognito user pools, user-migration trigger, Lite plan | Cognito developer guide; price list | ✅ |
| AppSync Events | AWS general reference (appsync.ap-south-1) and price list ($1/M operations) | ✅ |
| SES | AWS general reference | ✅ |
| End User Messaging SMS, India | SMS user guide | ✅ with DLT registration (§ in `BGM_AWS_MIGRATION_RISKS.md`) |
| Amazon Bedrock | Bedrock model/region table | ✅ (some models; some only via cross-region inference, which can process data outside India) |
| AWS Backup for Aurora | Backup feature table | ✅ |
| New AWS Amplify | Amplify guide | ✅ (Mumbai listed) |
