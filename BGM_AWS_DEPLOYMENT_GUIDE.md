# BGM on AWS — Deployment guide

Each step is either a command from this repository or a console step that can't be coded. **Nothing here has been run against a real AWS account yet.** Do it in staging first. Production only after the founder approves.

## 0. Before you start

- An AWS account (separate staging and production accounts recommended), with root MFA on and IAM Identity Center for people.
- On your computer: Node 22+, AWS CLI v2 signed in (`aws sso login`), this repository on branch `claude/bgm-production-readiness-kzs130`.
- In `infra/config.mjs`: set `account` for each stage and `alertEmail`.

## 1. Infrastructure (CDK)

```bash
cd infra && npm ci && npm test
```

```bash
npx cdk bootstrap aws://<ACCOUNT_ID>/ap-south-1
```

```bash
npx cdk diff -c stage=staging
```

```bash
npx cdk deploy -c stage=staging
```

Confirm the alert e-mail subscription from your inbox. Note the outputs: `DbClusterArn`, `DbAdminSecretArn`, `DbAppSecretArn`, `DbWorkerSecretArn`, `FilesBucket`, `UserPoolId`, `UserPoolClientId`, `LiveHttpEndpoint`, `LiveRealtimeEndpoint`, `CronSecretArn`, `AmplifyRoleArn`, `FirebaseKeySecretArn`.

## 2. Database schema and logins

```bash
export AWS_REGION=ap-south-1 DB_CLUSTER_ARN=<DbClusterArn> DB_ADMIN_SECRET_ARN=<DbAdminSecretArn> DB_APP_SECRET_ARN=<DbAppSecretArn> DB_WORKER_SECRET_ARN=<DbWorkerSecretArn>
```

```bash
(cd migration/aws && npm ci) && node db/apply-migrations.mjs
```

This applies `db/migrations/*.sql` in order, through the Data API, and creates `bgm_app_login` and `bgm_worker_login` with the passwords CDK generated. Running it again changes nothing.

## 3. Secrets that only you have

```bash
aws secretsmanager put-secret-value --secret-id <FirebaseKeySecretArn> --secret-string '<Firebase web API key>'
```

Razorpay, the cron secret and any SMTP fallback go into Amplify's environment secrets (step 5), never into files.

## 4. E-mail (SES) and SMS

- **SES** (production stack): CDK created the `gymos.app` identity. Add the three DKIM CNAME records it shows to the gymos.app DNS. Then request production access (SES console → Account dashboard).
- **SMS**: register with DLT (entity, the sender ID header, every template) through an Indian operator portal. Then, in AWS End User Messaging SMS, register the sender ID for India with the DLT entity and template IDs. Until then BGM keeps using Twilio, or SMS stays off.

## 5. Amplify app

1. Amplify console (Mumbai) → **Deploy from GitHub** → `rijul-12/GYM-OS-3`. Production branch `main`; this branch deploys as preview.
2. **Execution role**: choose the existing role `bgm-<stage>-amplify` (output `AmplifyRoleArn`). Permission mode **Full**.
3. Environment variables for the preview (staging) environment: the output values above, plus `NEXT_PUBLIC_APP_URL`, the Razorpay keys and `CRON_SECRET`. Mark secrets as Secret. The full list is in `BGM_AWS_AMPLIFY_MIGRATION.md` §5; the AWS ones are added as the code moves to them.
4. Put the Amplify app's id in `amplifyAppId` in `infra/config.mjs` and run `npx cdk deploy` again, so the role trusts only this app (until then it trusts any Amplify app in your account).
5. Deploy. Then follow `BGM_AWS_AMPLIFY_MIGRATION.md` §10 checks.

## 6. Daily job

In `infra/config.mjs` set `enableDailyJob: true` (the job calls `appUrl` + `/api/cron/subscriptions`; set `appUrl` to the address being tested). Then:

```bash
npx cdk deploy -c stage=staging
```

Check the next morning that the CloudWatch alarm stayed green and the log shows `status 200`.

## 7. Data and files (staging rehearsal)

1. Back up: `gcloud firestore export gs://<backup-bucket>/$(date +%F)`, and copy the Storage bucket.
2. Export:
   ```bash
   node migration/aws/export-firebase.mjs ./export-$(date +%F)
   ```
   Use a read-only service account in `FIREBASE_*`.
3. Import into **staging**:
   ```bash
   DATABASE_URL=… node migration/aws/import-to-postgres.mjs ./export-… --dry-run
   ```
   Then the same without `--dry-run`. Review `_import_report.json`.
4. Files:
   ```bash
   gsutil -m rsync -r gs://<firebase-bucket> ./files && aws s3 sync ./files s3://<FilesBucket>/
   ```

> The import script connects with `pg` (`DATABASE_URL`). Aurora has no public endpoint, so run it from AWS CloudShell in the database's VPC, or add a Data API mode before the production run. This is open work, listed in the final report.

## 8. Production

Repeat 1–6 with `-c stage=production` (termination protection and deletion protection are on). Data import and DNS happen only in the cutover (`BGM_AWS_ROLLBACK_PLAN.md`), with founder approval.

## 9. Domain

Amplify → Custom domains → add `gymos.app` and `www.gymos.app`. Amplify shows a CNAME for certificate validation plus the records for the site. Add them where gymos.app's DNS is hosted (not yet known). Keep the TTL at 300 s before cutover so a rollback takes effect quickly. **Don't change DNS before the cutover is approved.**
