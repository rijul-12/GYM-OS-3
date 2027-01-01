# BGM — Moving hosting from Vercel to the new AWS Amplify

Scope: **hosting only.** Firebase Authentication, Cloud Firestore, Firebase Storage, Razorpay, e-mail and SMS stay as they are. Nothing in this change touches the Firebase project, its data or its rules. BGM doesn't use an Amplify backend (Amplify's own database and sign-in), and you shouldn't add one.

Status (26 Dec 2026): **the repository is prepared, and AWS's own Next.js adapter was run on BGM locally, on Node.js 24.** The output was then served the way Amplify serves it, and every test suite passes against it. **Nothing has been deployed to AWS**: no AWS account was available. Anything about the live AWS service comes from AWS's documentation (read 26 Dec 2026) and is marked "verify after the first deploy" where it matters. Vercel is untouched and remains the rollback.

"The new AWS Amplify" (also called Amplify Gen 3) is a different product from the older **Amplify Hosting**. It is configured with `amplify.jsonc` and the `aws amplifygen3` command-line tool, and its docs are at docs.aws.amazon.com/amplify/latest/userguide. AWS recommends it for new apps.

---

## 1. Compatibility findings

| BGM uses | New AWS Amplify (docs) | What I checked locally | Result |
|---|---|---|---|
| Next.js **15.5.31** | 15.5.15 and later supported; 16.2+ recommended | Adapter build succeeded | ✅ |
| Node.js (tested on 22) | Everything builds and runs on **Node.js 24**; no other choice | `npm ci` + adapter build + all suites on Node 24.24.0; manifest says `NodeJs-24.x` | ✅ |
| App Router, Server Components, Server Actions | Supported; "server-rendered pages, API routes, and server actions run in one compute function" | All suites pass through the adapter's server function | ✅ |
| `middleware.js` (default runtime, cookie redirects) | Supported on 15.5 with the edge runtime; runs in a separate function **before** the cache; 10 s limit | Ran AWS's middleware function: signed-out redirect, wrong-role redirect, cookie clearing all correct | ✅ |
| Middleware matcher (skips `api`, `_next/static`, `_next/image`, images, favicon, manifest) | Matcher decides which requests pay for a middleware call | Carried into the manifest unchanged | ✅ No change needed |
| Streaming / `loading.js` skeletons | Supported ("response streaming") | Adapter keeps streaming (`compress:false` patch) | ✅ |
| `revalidatePath` (55 calls) | On-demand revalidation supported | Pages are all dynamic and `no-store`, so nothing is cached at the edge anyway | ✅ |
| Security headers in `next.config.js` `headers()` | Applied at the edge; a `has`/`missing` rule would fail the build | BGM has none of those; the manifest contains all six headers | ✅ |
| `output: 'standalone'` | "No change to your next.config file" | The adapter uses the standalone server itself | ✅ Keep it |
| `next/image` (Pexels, Firebase Storage) | Image optimization supported | Remote patterns carried into the manifest | ✅ Verify one image after deploy |
| Uploads through Server Actions up to 4 MB | Request body limit **6 MB** | — | ✅ |
| Slowest request | SSR timeout **60 s**; middleware 10 s | The daily job declares `maxDuration = 60` already | ✅ |
| Server memory | 2,048 MB per invocation | — | ✅ |
| Build output | 512 MB per function; ≤ 10,000 files and ≤ 1 GB extracted | **53 MB, 2,273 files** | ✅ |
| Edge-runtime routes | Not supported | BGM has none | ✅ |
| Server settings at runtime | Real runtime variables and **secrets** via `process.env` | Server read every setting from its runtime environment | ✅ No build trick needed |
| Variable size | **All names + values in one environment ≤ 4 KB** | Estimated ~3 KB for BGM (the private key alone is ~1.7 KB) | ⚠️ Fits, but there's little room left |
| Vercel Cron (`vercel.json`) | No scheduler for apps without an Amplify backend | — | ⚠️ Replaced by GitHub Actions (section 6) |
| Client IP for rate limits | Not documented | Code now prefers `cloudfront-viewer-address` | ⚠️ Verify on System Health after deploy |
| npm 11 (ships with Node 24) | — | It skips two dependency install scripts (`@firebase/util`, `protobufjs`); both are harmless here: one only acts when `FIREBASE_WEBAPP_CONFIG` is set, the other only prints version warnings | ✅ |

**Nothing blocks hosting BGM on the new AWS Amplify.** The real risk is the plan limits in section 2, not compatibility.

## 2. Plan and cost — read before going live

The new Amplify has monthly plans. **When an allowance runs out, the site stops, not just slows:**

| | Basic (free) | Pro ($20/mo) | Pro Plus ($45/mo) |
|---|---|---|---|
| Compute (server rendering, middleware, **and builds**) | 5 vCPU-hours | 100 vCPU-hours | 150 vCPU-hours |
| CDN requests | 1 million | 1 million | 10 million |
| Data transfer | 100 GB | 1 TB | 50 TB |
| When compute runs out | **Server rendering pauses** and builds are blocked until the month resets | Same, unless overage is on (paid, with a cap you set) | Same as Pro |
| When CDN requests run out | **Website stops being served** above 1 M | Stops above **3 M** (or 3 months over) | Stops above 30 M |

Every BGM page is rendered on the server, so a compute pause means every BGM page fails until the month resets.

Measured locally: a first visit costs about **27** CDN requests, and each later page about **5**, because scripts are cached by the browser. A member's check-in (open link, check in, finish) is roughly 15–25 requests. **Correction (26 Dec 2026): eight BGM screens do poll.** Live Traffic re-fetches every 15 s, the owner dashboard and live views every 20 s, and payments, attendance logs, the trainer home and the member portal every 30 s, while they are visible. One Live Traffic screen left open 14 hours a day makes about 100,000 requests a month. This earlier version of the guide said no screen polled; that was wrong. Replacing polling with push updates is part of the full AWS move (`BGM_AWS_REALTIME_ARCHITECTURE.md`). A rough guide:

- **1 million requests ≈ 1,500 check-in visits a day**, before owners' and trainers' use.
- **3 million ≈ 4,500 a day.**

**Recommendation:**
- Basic is fine for staging.
- Use **Pro for production**, turn on **overage with a cap** so compute can't pause the site, and watch usage in the console.
- Each build uses compute too. To avoid double builds of each commit on a pull request, run `aws amplifygen3 env edit --deploy-on-push disable --env preview`.
- Move to Pro Plus before CDN requests approach 3 million a month.

Runtime logs go to CloudWatch and **never expire by default**, so their storage cost grows. Set a retention period (for example 30 days) on the log group `/aws/amplifygen3/bgm/<environment>/runtime-logs.local`.

---

## 3. Files changed

| File | Change | Why |
|---|---|---|
| `amplify.jsonc` (new) | App `bgm`: install `npm ci`; build `npx @aws-amplifygen3/adapter-nextjs`; output `.amplify`; environments `production` and `preview` | AWS's documented setup for Next.js. No `next.config.js` change |
| `.gitignore` | `/.amplify/` | Build output |
| `lib/server/client-ip.js` (new), `lib/server/rate-limit.js` | Client IP: `cloudfront-viewer-address` first, then `x-forwarded-for`, then `x-real-ip` | Behind CloudFront a browser can forge the first `x-forwarded-for` entry and dodge per-IP limits. No change on Vercel |
| `actions/db/superadmin.js` | System Health shows which header the client IP came from | To confirm the item above on the real deployment |
| `app/api/cron/subscriptions/route.js` | Owner trial/subscription reminders aren't sent twice when the job runs twice in a day | Retries, or Vercel and the new scheduler overlapping during the move |
| `.github/workflows/daily-cron.yml` (new) | Daily call at 01:30 UTC; **does nothing until `BGM_CRON_URL` is set** | Replaces Vercel Cron (section 6) |
| `tests/unit/hosting.test.mjs` (new) | 3 client-IP tests | |
| `tests/e2e/trainer.mjs` | Waits for the sign-out redirect before checking it | The check raced the redirect |
| `BGM_AWS_AMPLIFY_MIGRATION.md` | This document | |

The earlier classic-Amplify files (`amplify.yml`, `scripts/amplify-write-env.mjs`) were removed: the new Amplify has real runtime variables, so they aren't needed.

Not changed: `vercel.json`, `next.config.js`, `middleware.js`, Firebase config and rules, `.env.example`. The privacy page says BGM is hosted on Vercel; change it on the day production moves (section 11).

---

## 4. Build configuration

```jsonc
{
  "name": "bgm",
  "deploy": {
    "install": "npm ci",
    "build": "npx @aws-amplifygen3/adapter-nextjs",
    "output_directory": ".amplify"
  },
  "env": { "production": {}, "preview": {} }
}
```

- The adapter runs `next build` (including lint) and writes `.amplify/`. Locally it took **55 seconds**.
- Build caching is on by default.
- The app name `bgm` must be unique in your AWS account. If it's taken, change `name` here and in the commands below.
- `aws amplifygen3 create` and `aws amplifygen3 local init` rewrite this file and drop its comments. Check it after running either.
- A build fails visibly if `next build` fails, for example on a lint error. Nothing is deployed in that case and the previous deployment keeps serving.

---

## 5. Environment variables

The new Amplify gives variables to both the build and the running server, and supports real **secrets** whose values can't be read back. Each variable belongs to one environment (`production` or `preview`). In the console you can tick both when adding.

**Console:** Amplify console → app `bgm` → **Environment variables** → **Add** → **Manual**. Enter key and value, tick **Secret** where the table says so, choose the environments, then **Save**, then **Redeploy**.

**CLI**, for a secret:

```bash
aws amplifygen3 var set RAZORPAY_KEY_SECRET --secret --env production
```

For a plain variable:

```bash
aws amplifygen3 var set APP_URL https://gymos.app --env production
```

Without `--env`, the command applies to `preview`. Changes take effect on the next deployment.

| Variable | Kind | Secret? | Required | Notes |
|---|---|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Public (in browser) | No | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Public | No | **Yes** | |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Public | No | **Yes** | |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Public | No | **Yes** | |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Public | No | **Yes** | |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Public | No | No | |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public | No | For payments | Key **id** only |
| `FIREBASE_PROJECT_ID` | Server | No | **Yes** | |
| `FIREBASE_CLIENT_EMAIL` | Server | Yes | **Yes** | From the service-account JSON |
| `FIREBASE_PRIVATE_KEY` | Server | **Yes** | **Yes** | Paste the `private_key` value as it appears in the JSON file, on one line with `\n` sequences. BGM converts them |
| `APP_URL` | Server | No | Recommended | Base of all e-mail links. Production: `https://gymos.app`. Preview: the preview URL Amplify prints |
| `EMAIL_FROM` | Server | No | Recommended | Same value as on Vercel |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` | Server | No | For SMTP e-mail | **`SMTP_PORT` must be 465 or 587**; AWS compute normally blocks port 25 |
| `SMTP_PASS` | Server | **Yes** | For SMTP e-mail | |
| `RESEND_API_KEY` | Server | **Yes** | Alternative to SMTP | |
| `SUPPORT_EMAIL` | Server | No | No | Defaults to `support@gymos.app` |
| `RAZORPAY_KEY_SECRET` | Server | **Yes** | For payments | Never with a `NEXT_PUBLIC_` name |
| `RAZORPAY_WEBHOOK_SECRET` | Server | **Yes** | For payments | Same as the Razorpay dashboard webhook |
| `PAYMENT_KEYS_SECRET` | Server | **Yes** | For gyms' own Razorpay | 32+ random characters; encrypts each gym's Razorpay Key Secret. Never change it once gyms have connected. |
| `RAZORPAY_API_BASE_FOR_TESTS` | — | — | **Never in production** | Automated tests only (points at a local fake Razorpay) |
| `TWILIO_ACCOUNT_SID` | Server | No | For SMS | |
| `TWILIO_AUTH_TOKEN` | Server | **Yes** | For SMS | |
| `TWILIO_MESSAGING_SERVICE_SID` or `TWILIO_PHONE_NUMBER` | Server | No | For SMS | |
| `CRON_SECRET` | Server | **Yes** | **Yes** for the daily job | Same value in GitHub (section 6) |
| `FIREBASE_WEBHOOK_SECRET` | Server | **Yes** | For deletion cleanup | Must equal the Cloud Function's `BGM_WEBHOOK_SECRET` |

- **Don't set** the emulator variables (`*_EMULATOR_HOST`) or `NODE_ENV`, nor any name starting `AWS_` (reserved by AWS).
- **Use different secrets in preview and production** where you can: Razorpay test keys in preview, live keys only in production.
- **Size limit:** all names and values in one environment, together, must stay under 4,096 bytes, **including variables Amplify adds itself** for a backend database. If the app has the built-in database switched on, the full list above exceeds the limit (seen: 4,164 bytes, "Total size of merged environment variables exceeds the 4096 byte limit"). Leave out `FIREBASE_PROJECT_ID` (the server falls back to `NEXT_PUBLIC_FIREBASE_PROJECT_ID`), `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` and `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` (worked out from the project id as `<id>.firebaseapp.com` and `<id>.firebasestorage.app`; set the bucket only for an older `<id>.appspot.com` project), `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` (unused) and `SMTP_SECURE` (port 465 now implies TLS).
- **After the first deploy:** Super Admin → System Health lists by name any variable the server can't see.

Vercel won't show values marked *Sensitive*, so get the originals: the Firebase service-account JSON (or generate a new key), the SMTP password, and so on. `CRON_SECRET`, `FIREBASE_WEBHOOK_SECRET` and `EMAIL_FROM` are the ones I set on Vercel earlier. `FIREBASE_WEBHOOK_SECRET` can be viewed there. `CRON_SECRET` is Sensitive, so generate a new one for Amplify and GitHub.

---

## 6. Daily job (replaces Vercel Cron)

The new Amplify schedules jobs only as Lambda functions attached to an Amplify backend, which BGM doesn't have. Use the **GitHub Actions workflow** in this branch (`.github/workflows/daily-cron.yml`):

- It calls `/api/cron/subscriptions` at 01:30 UTC (07:00 IST), the same time as `vercel.json`.
- It waits up to 2 minutes for the job.
- It shows a failure in GitHub if the job doesn't return 200.
- It runs from `main` only, so it starts after the merge, and does nothing until you set the variable.

The job is now safe to run twice in a day, so a day of overlap with Vercel's cron sends no duplicate reminders.

---

## 7. AWS steps

**Before you start:** an AWS account with permission to use Amplify. You need the AWS CLI v2 only for the CLI steps; check with `aws amplifygen3 help`.

1. **Region.** Open the Amplify console in **Asia Pacific (Mumbai) ap-south-1**. Server rendering is offered there, and it's close to your users.
2. **Plan.** Basic is fine to start; switch to Pro before real gyms use it (section 2).
3. **Create the app from GitHub.**
   - Choose **Deploy from GitHub** and install the Amplify GitHub app. "Only select repositories" with `rijul-12/GYM-OS-3` is enough.
   - **Branch:** `main`. This becomes the production branch, and every other branch, including `claude/bgm-production-readiness-kzs130`, deploys to **preview**. Production gets no traffic until you add a domain, so its first build of the old `main` is harmless.
   - **App name:** `bgm`. **Root directory:** `./`. Leave **Framework** and the install/build commands as detected.
   - Let Amplify create the IAM role.
   - Add the **preview** variables now, from section 5, or add them before the first preview build.
   - Choose **Create and Deploy**.
4. **Build the preview.** Push any commit to the branch (or ask me to). The green **Redeploy** button shown after saving variables does **not** work for preview: it fails with "A git deployment to this environment must name its branch". **Deployments → Create deployment** with that branch and the preview environment also failed ("Deployment failed for: preview", seen 27 Dec 2026). Push a commit to the branch instead: preview builds start on every push. Each preview build also gets its own address (`https://<deployment-id>--<app>.amplify.app`), but the deployment details page shows a fixed **Preview URL** (`https://preview-<id>--<app>.amplify.app`) that always serves the latest successful preview build. Leave `APP_URL` unset during testing (it costs bytes against the 4 KB limit below) and e-mail links use `https://gymos.app`. The preview URL looks like `https://preview-xxxx--bgm-xxxxxx.amplify.app/`.
5. **Set `APP_URL`** for preview to that URL and redeploy, so e-mail links point at it.
6. **Optional:** to build each pull-request commit once instead of twice, run `aws amplifygen3 env edit --deploy-on-push disable --env preview`.
7. **Logs:** Amplify console → **Logs** → choose the environment → **Runtime**. From the CLI: `aws amplifygen3 logs get --env preview`. Set retention on the CloudWatch log group (section 2).
8. **Access control:** don't turn it on for preview while you test. It would block phones scanning the QR link and Razorpay's test webhook.

## 8. Firebase and third-party settings

**Firebase (no change to the project, database or rules):**
- **Browser API key restrictions — check this.** Google Cloud console → APIs & Services → Credentials → the browser key used as `NEXT_PUBLIC_FIREBASE_API_KEY`. If **Application restrictions** is *Websites*, add `https://*.amplify.app/*` and keep `https://gymos.app/*`. Otherwise sign-in fails on Amplify.
- **Authorized domains:** BGM signs in with email and password only, and its reset and verification links open on BGM's own domain, so this list **isn't needed**. Adding the Amplify URL is harmless.
- **Cloud Function** (account-deletion cleanup) posts to `https://gymos.app` and follows the domain when DNS moves. Don't point it at preview.
- **Preview uses your real Firebase project**, as the Vercel preview does today. Delete test gyms afterwards. A separate Firebase project for preview is safer if you can set one up.

**Razorpay:**
- Checkout works on any domain.
- The production webhook `https://gymos.app/api/webhooks/razorpay` moves with DNS.
- For preview, add a **test-mode** webhook to `https://<preview-url>/api/webhooks/razorpay` and use test keys.

**E-mail:** links use `APP_URL`. **SMS:** Twilio HTTPS API, nothing host-specific.

**QR codes:** printed codes contain `https://gymos.app/checkin/<code>` and keep working after DNS moves. On preview, open `https://<preview-url>/checkin/<code>` instead.

**Vercel references in code:** comments only, plus the privacy page's hosting line. No code calls Vercel.

---

## 9. Domain: gymos.app (no DNS change made)

gymos.app isn't attached to either Vercel project, and I couldn't see who serves it or where its DNS is managed. **Find that out first.**

When staging passes section 10 and you approve the move:

1. Amplify console → **Domains** → **Add custom domain** → `gymos.app`. Choose **Manually managed**, unless the DNS is in Route 53 in the same account, in which case Amplify creates the records. Connect it to **production**, and tick **Also create www. subdomain**, which redirects `www.gymos.app` to `gymos.app`.
2. Add the records Amplify shows, under **Activation progress** or via `aws amplifygen3 domain get gymos.app`. Expect:
   - a **CNAME** for certificate validation, which you add right away and keep for good;
   - a record that **routes the domain to Amplify**. For the root (`gymos.app`) your DNS provider needs ALIAS/ANAME or CNAME-flattening support. If it has none, use **Amplify managed** (nameserver delegation) instead;
   - possibly a **TXT** record proving ownership, if the domain is in use elsewhere today.
3. If the domain has **CAA** records, they must allow Amazon to issue certificates.
4. Setup fails after **72 hours** if a record is missing; fix it and choose **Retry**.
5. A day before, lower the TTL of the current root and www records (for example to 300 seconds), and **write down their current values** for rollback.

Each hostname is its own domain on the new Amplify. Moving from another host means a short switch-over as DNS changes, not zero downtime.

---

## 10. Tests and results

Run here, without AWS. The app was built with **AWS's adapter on Node.js 24.24.0** after a fresh `npm ci`. Its output was served as Amplify serves it:

- static files from `.amplify/static`;
- requests in the middleware matcher sent to AWS's middleware function (`compute/middleware`, run via its own HTTP entry point);
- everything else sent to AWS's server function (`compute/default`).

Settings were passed as runtime environment variables. Firebase ran in local emulators.

| Test | Result |
|---|---|
| Unit tests | **24/24** (21 existing + 3 client-IP) |
| Lint, `next build` | Clean |
| Adapter build | Succeeded, 55 s; output 53 MB / 2,273 files; security headers and image settings in the manifest |
| Middleware function | Signed-out `/dashboard` and `/portal` → `/login`; member opening `/dashboard` → `/portal`; expired cookie cleared on `/login?expired=1` |
| Pages | `Cache-Control: private, no-cache, no-store` (Amplify won't cache them); security headers present |
| Core flows | **33/33** |
| Trainer suite | Pass |
| Razorpay webhook suite | **11/11** |
| Lifecycle (renewals, import, e-mail links, Super Admin) | **24/24** |
| Screen sizes, four portals | **446 checks, 0 problems** |
| 20 simulated devices | **20/20 personas, 35/35 steps, 0 page errors** |
| Daily job run twice for a gym 7 days from trial end | **1** reminder |
| Local stand-in errors | 0 across ~7,000 requests (5,438 through the middleware function: 17 redirects, 3 cookie clears) |

**Not tested — needs the real AWS deployment:**

- Amplify's build service, CDN, firewall and certificate.
- Which client-IP header arrives.
- Real Firebase, Razorpay, e-mail and SMS from AWS.
- Plan metering.
- The GitHub Actions schedule.

My stand-in for Amplify's edge is a test harness, not Amplify.

**After the first preview deploy, check in this order:**
1. Super Admin → System Health: everything you configured shows green. "Client IP for rate limiting" shows **your** IP, ideally from `cloudfront-viewer-address`.
2. Register a test gym; sign in and out; open `/dashboard` signed out (must go to `/login`).
3. Profile photo upload, owner and member.
4. Add and approve a member. Open `/checkin/<code>` on a phone, check in, and complete the session; Live Traffic goes up, then down.
5. Password-reset e-mail arrives, and its link opens on the preview URL.
6. Razorpay test payment with the preview webhook: shown as verified.
7. CSV import of a few hundred rows.
8. Run the daily job once by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<preview-url>/api/cron/subscriptions`.
9. `curl -I https://<preview-url>/` shows `X-Frame-Options` and `Strict-Transport-Security`.

Delete the test gym afterwards.

### On real AWS Amplify (27 Dec 2026, Mumbai, app `gym-os-3`)

| Check | Result |
|---|---|
| Preview builds of this branch | Succeed (about 1.5 min each) |
| Owner registration on the preview, against the real Firebase project | **Works** (confirmed by the owner in the browser) |
| Console "Redeploy" / "Create deployment" for preview | Fail; rebuild by pushing a commit (section 7) |
| Variables over 4,096 bytes with the built-in database's own variables | Build fails before starting; fixed by dropping three optional variables (section 5) |
| E-mail through Gmail SMTP from Amplify | Pending: test with "Forgot password" after the next build |

## 11. Production cut-over (needs your explicit go-ahead)

1. Merge the pull request into `main`. Vercel production updates as today, and Amplify **production** builds `main`.
2. Set the production variables (`APP_URL=https://gymos.app`, live Razorpay keys), redeploy production, and repeat section 10 on the production `amplify.app` URL.
3. Switch to the Pro plan with overage on and a cap.
4. Add `gymos.app` (section 9) and switch DNS.
5. Once gymos.app serves Amplify: in GitHub → Settings → Secrets and variables → Actions, set variable `BGM_CRON_URL=https://gymos.app/api/cron/subscriptions` and secret `BGM_CRON_SECRET` (same as Amplify's `CRON_SECRET`). Then disable the Vercel cron (Vercel → project → Settings → Cron Jobs). `vercel.json` stays.
6. Update the privacy page's hosting provider line.
7. Keep Vercel running, unchanged, for at least two weeks.

## 12. Rollback

- **A bad Amplify deployment:** Amplify console → Deployments → active deployment → **Rollback**, or `aws amplifygen3 rollback --env production`. Traffic returns to the previous deployment in about 5–10 seconds, custom domain included.
- **Leave Amplify after DNS moved:** set the gymos.app root and www records back to the values you wrote down. Firebase data is shared, so nothing needs copying. Re-enable the Vercel cron and clear `BGM_CRON_URL` in GitHub.
- **Before DNS moves:** nothing to undo. Delete the Amplify app if you abandon the move (`aws amplifygen3 app delete --app bgm`; permanent).
- **Code:** every change in this branch also works on Vercel. Revert the commit to undo it. The only new database field is `gym_subscriptions.lastOwnerReminder`, which is harmless if left.

## 13. Known limitations

- Not deployed or tested on AWS. The "verify" items in sections 1 and 10 stay open until the first preview deploy.
- Plan limits can take the site offline (section 2). This is a product rule of the new Amplify, not a BGM bug.
- Variables share a 4 KB budget per environment.
- The new Amplify builds only on Node.js 24. BGM passes on 24 here, but Vercel still builds with its own Node setting.
- Who serves gymos.app today, and where its DNS lives, is unknown from here.
