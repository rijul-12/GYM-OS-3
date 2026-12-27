# BGM on AWS — Cost estimate

Computed by `migration/aws/cost-model.mjs` from the **AWS public price list for Mumbai (ap-south-1), downloaded 26 Dec 2026**, and the new Amplify plan page. Every assumption is a named constant in that file: change one and rerun `node migration/aws/cost-model.mjs`. US dollars per month, before tax. Not a quote.

## Assumptions (per gym)

- 150 members; about 100 sign in during a month, plus 3 staff (103 monthly active users)
- 60 check-ins a day
- About 1,700 site requests a day **with push live updates** (no polling)
- 70% of requests run server code, 0.03 vCPU-seconds each
- 6 database statements per server request
- 60 e-mails and 15 MB of photos
- Database: about 35 MB per gym
- Average database capacity: 0.5 units (10 gyms) up to 1.5 (500 gyms)
- From 100 gyms: a standby database for fast failover

## Result

| | 10 gyms | 50 gyms | 100 gyms | 500 gyms |
|---|---:|---:|---:|---:|
| Amplify plan | $20.00 | $45.00 | $45.00 | $45.00 |
| Aurora compute | $65.70 | $78.84 | $210.24 | $394.20 |
| KMS key | $1.00 | $1.00 | $1.00 | $1.00 |
| Secrets Manager | $2.00 | $2.00 | $2.00 | $2.00 |
| Aurora storage + I/O | $0.26 | $1.29 | $2.59 | $12.93 |
| RDS Data API | $0.85 | $4.25 | $8.50 | $42.52 |
| Cognito (Lite) | $0.00 | $0.00 | $1.65 | $228.25 |
| AppSync Events | $0.13 | $0.64 | $1.28 | $6.41 |
| SES e-mail | $0.06 | $0.30 | $0.60 | $3.00 |
| CloudWatch logs | $0.11 | $0.53 | $1.05 | $5.25 |
| S3 storage | $0.00 | $0.02 | $0.04 | $0.19 |
| **Total / month** | **$90** | **$134** | **$274** | **$741** |
| Amplify plan | Pro | Pro Plus | Pro Plus | Pro Plus |
| CDN requests / month | 0.51 M | 2.55 M | 5.10 M | 25.50 M |
| Amplify vCPU-hours | 4.97 | 16.88 | 31.75 | 150.75 |
| Aurora instances | 1 | 1 | 2 (standby) | 2 (standby) |

Fixed costs (paid even with no traffic): Amplify plan, Aurora compute, KMS, Secrets Manager. At 10 gyms they are about $89 of the $90.

## The expensive choices, and how to control them

1. **Aurora's always-on minimum is the biggest cost at small scale:** 0.5 units × 730 h × $0.18 = **$65.70/month**, with or without users. It never pauses in production because waking takes 15–30 s, which a member at the gym door would feel.
   - **Staging pauses when idle** (minimum 0), so it costs storage only when unused.
   - The cheaper alternative is the new Amplify's built-in database (inside the plan price). It has a business cost: **every user resets their password** (`BGM_AWS_ARCHITECTURE.md` §5).
2. **The standby database doubles database compute** (+$66 at 0.5 units). `dbStandby: false` by default. Without it, a hardware failure means about 10 minutes of downtime while Aurora replaces the instance. Turn it on when downtime costs more than $66 a month.
3. **Polling.** If the eight screens keep refreshing every 15–30 s instead of using push updates:
- 10 gyms: 1.5 M requests/month, plan Pro Plus, total $117
- 50 gyms: 7.7 M requests/month, plan Pro Plus, total $142
- 100 gyms: 15.3 M requests/month, plan Pro Plus, total $291 — 15.3 M CDN requests > 10 M included (overage billed)
- 500 gyms: 76.5 M requests/month, plan Pro Plus, total $826 — 76.5 M CDN requests > 10 M included — SITE STOPS without overage; 448 vCPU-hours > 150 included (overage billed or compute pauses)
   Push updates cost about $1 a month at 100 gyms. Replacing polling is the most valuable cost item in the migration.
4. **Cognito.** Free up to 10,000 monthly users on the Lite plan, then $0.0055 per user. At 500 gyms it is the second-biggest line ($228). The Essentials plan would be 2.7× that, for features BGM doesn't use.
5. **SMS is not in the table.** Prices for India weren't in the price list I could read. SMS is billed per message by the operator and usually costs far more than e-mail. Check it in the AWS SMS pricing page and keep reminder SMS optional per gym.

## Not included

- Data transfer out: small. Pages and photos are served by Amplify's CDN, which is inside the plan.
- AWS Backup storage after the first year: grows with the 8-year monthly copies, about $0.02 per GB-month.
- Tax (18% GST on AWS invoices in India).
- Support plans.
- Firebase and Vercel during the transition: both keep running until the stability period ends.

## Cost controls already in `infra/`

- AWS Budgets on a monthly limit, $40 staging and $150 production: alerts at 50% and 80% of actual spend and at 100% of forecast. **Alerts are sent only once `alertEmail` is set** in `infra/config.mjs` (it is empty now).
- Database capacity has a ceiling: 2 units staging, 8 production. An alarm fires above 80% of it.
- Logs expire: 1 month for the database and live updates, 3 months for the two Lambda functions.
- Old file versions expire after 30 days. Incomplete uploads are removed after 1 day.

Also do, in the AWS console:
- Turn on **Cost Anomaly Detection**.
- On Amplify Pro, turn on overage with a **spending cap**, so the site keeps serving instead of stopping when an allowance runs out.
