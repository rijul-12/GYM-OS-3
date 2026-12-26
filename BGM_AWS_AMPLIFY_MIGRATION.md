# BGM — Moving hosting from Vercel to AWS Amplify Hosting

Scope: **hosting only.** Firebase Authentication, Cloud Firestore, Firebase Storage, Razorpay, e-mail and SMS stay exactly as they are. Nothing in this change touches the Firebase project, its data or its rules.

Status (26 Dec 2026): **the repository is prepared and the build was rehearsed locally. Nothing has been deployed to AWS.** No AWS account was available to this work, so every statement about how BGM behaves *on Amplify itself* is taken from AWS's documentation and is marked "verify after the first deploy" where it matters. Vercel is untouched and remains the rollback.

---

## 1. Which Amplify — read this first

AWS now has **two** products with "Amplify" in the name, and the documentation was reorganised recently:

| | **Amplify Hosting** (classic) — *what you asked for* | **"The new AWS Amplify"** |
|---|---|---|
| Docs | docs.aws.amazon.com/amplify/hosting/userguide | docs.aws.amazon.com/amplify/latest/userguide |
| Config file | `amplify.yml` | `amplify.jsonc` + `aws amplifygen3` CLI |
| Next.js versions | 12 through 15 | 15.5.15 and later (16.2+ recommended) |
| Server settings at runtime | Only by writing them into `.env.production` during the build; AWS warns that anyone with access to the deployment artifacts can read them | Real runtime variables and secrets (`process.env`, values can't be read back) |
| Streaming (loading screens) | Not supported — pages arrive in one piece | Supported |
| On-demand revalidation | Not supported | Supported |
| Request body limit | Not documented | 6 MB |
| SSR timeout | Not documented | 60 s (middleware 10 s) |
| Scheduled jobs (cron) | None | None documented |
| AWS's own advice | "We recommend using the latest AWS Amplify for new web app deployments." | — |

**This preparation targets classic Amplify Hosting with `amplify.yml`, as requested.** BGM is compatible with it (section 2). The new AWS Amplify would handle secrets more cleanly and is what AWS recommends for new apps, so it is worth considering. It needs a different config file (`amplify.jsonc`) and the `aws amplifygen3` CLI, its free plan allows one deployment at a time, and BGM has not been tried on it. Tell me if you want that path instead; the code changes below work on both.

---

## 2. Compatibility findings (classic Amplify Hosting)

What BGM uses, checked against the current Amplify Hosting docs:

| BGM uses | Amplify Hosting | Result |
|---|---|---|
| Next.js **15.5.31**, App Router, Server Components | "Next.js versions 12 through 15", "Next.js 13 app directory" supported | ✅ Compatible |
| Server Actions (all writes go through them) | Not listed as unsupported; they are part of the app directory | ✅ Expected to work — **verify after first deploy** (sign-in, add member, check-in) |
| `middleware.js` (cookie-based redirects, default runtime, no Node-only APIs) | "Middleware" supported; "Edge API Routes" unsupported | ✅ BGM has no Edge API routes. Verify: signed-out visit to `/dashboard` must redirect to `/login` |
| 6 API routes (`/api/...`), all Node runtime | API routes supported | ✅ |
| `loading.js` skeletons / Suspense (streaming) | "Next.js streaming" unsupported | ⚠️ Works, but each page is sent in one piece: no skeleton on first load, and slow pages feel slower. No code change needed |
| `revalidatePath` in Server Actions (55 calls) | On-demand ISR unsupported | ✅ No effect expected: every page is dynamic (`force-dynamic` root layout) and was confirmed to send `Cache-Control: private, no-cache, no-store`, so nothing is cached server-side to revalidate. The refresh after an action is done by Next.js itself |
| `unstable_after` / `after()` | Unsupported | ✅ Not used |
| `next/image` (login and register pages, Pexels and Firebase Storage images) | Supported, Sharp installed automatically, output ≤ 4.3 MB | ✅ |
| `headers()` in next.config.js (security headers, no `has`/`missing` conditions) | Supported (conditional rules are the documented exception) | ✅ Verify headers on first deploy |
| `output: 'standalone'` | Not mentioned as required or forbidden | ⚠️ Left unchanged (Vercel ignores it). If the first Amplify build fails on size or startup, removing this line is the first thing to try |
| Build output (without `.next/cache`) | SSR build output limit 220 MB | ✅ 124 MB measured locally |
| Largest response | 5.72 MB | ✅ Pages and API responses are far smaller |
| Profile photo / import uploads through Server Actions, up to 4 MB (`bodySizeLimit: '4mb'`) | Not documented for classic | ⚠️ Verify: upload a profile photo and import a few hundred CSV rows after the first deploy |
| Node.js | Runtime matches the build's Node major; 20, 22, 24 supported; 18 and older blocked | ✅ Pinned to Node 22 (what BGM is tested on) |
| Vercel Cron (`vercel.json`) | No scheduler | ⚠️ Replaced — see section 6 |
| Server settings at runtime | Only via `.env.production` written at build | ⚠️ Handled by a new build step — see section 4 |
| Client IP for rate limits (`x-forwarded-for`) | Not documented. CloudFront *appends* to a browser-supplied `x-forwarded-for`, so its first entry can be forged | ⚠️ Fixed in code — see section 3 |

**Nothing found that blocks hosting BGM on Amplify Hosting.** The open questions are marked "verify" and are covered by the test list in section 10.

---

## 3. Files changed

| File | Change | Why |
|---|---|---|
| `amplify.yml` (new) | Build spec: Node 22 via nvm, `npm ci`, runtime-settings step, `npm run build`, `baseDirectory: .next`, cache for `node_modules` and `.next/cache` | Amplify reads this from the repository root; Vercel ignores it |
| `scripts/amplify-write-env.mjs` (new) | Writes the server settings BGM uses into `.env.production` at build time | See section 4 |
| `lib/server/client-ip.js` (new), `lib/server/rate-limit.js` | Client IP now prefers `cloudfront-viewer-address` (set by CloudFront itself, can't be forged), then `x-forwarded-for`, then `x-real-ip` | On CloudFront a visitor could otherwise send a fake `x-forwarded-for` and dodge per-IP limits on sign-in, password reset and invite lookups. No change on Vercel, where that header is absent |
| `actions/db/superadmin.js` | System Health shows which header the client IP was read from, and the IP | Lets you confirm the item above on the real Amplify deployment |
| `app/api/cron/subscriptions/route.js` | Owner trial/subscription reminders (14, 7, 3, 1 days) are recorded and not sent twice | The job could send the same reminder twice if run twice in a day (a scheduler retry, or Vercel and the new scheduler both running during the move). Member reminders already had this guard |
| `.github/workflows/daily-cron.yml` (new) | Daily call to the job at 01:30 UTC; **does nothing until you set `BGM_CRON_URL`** | Amplify has no cron (section 6) |
| `tests/unit/hosting.test.mjs` (new) | 6 tests: client IP order and IPv6, settings file round trip, missing-setting and secret-name failures | |
| `tests/e2e/trainer.mjs` | Waits for the sign-out redirect before checking it (same fix the lifecycle suite already had) | The check raced the redirect |
| `BGM_AWS_AMPLIFY_MIGRATION.md` (new) | This document | |

Not changed: `vercel.json`, `next.config.js`, Firebase config, Firestore/Storage rules, `.env.example`. The privacy page still says the app is hosted on Vercel; change it on the day production moves (see section 11).

---

## 4. Build configuration and runtime settings

`amplify.yml`:

```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - nvm install 22
        - nvm use 22
        - node --version
        - npm ci
    build:
      commands:
        - nvm use 22
        - node scripts/amplify-write-env.mjs
        - npm run build
  artifacts:
    baseDirectory: .next
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
      - .next/cache/**/*
```

**Why the extra script.** Amplify Hosting passes console environment variables to the build but not to the running server. AWS's documented fix is `env | grep -e NAME >> .env.production`. That one-liner is unsafe for BGM:

- It breaks the multi-line `FIREBASE_PRIVATE_KEY`.
- Next.js expands `$` signs in `.env` files, so a password containing `$` would be changed.
- A loose pattern copies variables the server doesn't need.

`scripts/amplify-write-env.mjs` instead:

- writes only the variables BGM reads (the allowlist in section 5), never `env` wholesale;
- reads the file back with Next.js's own loader (`@next/env`) and checks every value arrives unchanged, trying another quoting style if one doesn't;
- **stops the build** with the variable's name if a required Firebase setting is missing, if a value can't be passed safely, or if a secret-looking variable has a `NEXT_PUBLIC_` name (those are copied into every visitor's browser);
- never prints a value, and leaves no file behind when it fails. `.env.production` is git-ignored.

**What AWS warns about this method:** "any user with access to deployment artifacts can read them." The values never reach browsers: only `NEXT_PUBLIC_` names do, and those are public by design. They are readable by people who can download build artifacts in your AWS account. Keep AWS account access to the people who are already allowed to see the Vercel settings. The new AWS Amplify (section 1) avoids this.

---

## 5. Environment variables

Set these in **Amplify console → your app → Hosting → Environment variables**. Copy the values from Vercel. Vercel won't show values marked *Sensitive*, so you need the originals: the Firebase service-account JSON, the SMTP password, and so on.

| Variable | Kind | Required | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Public (in browser) | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Public | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Public | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Public | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Public | **Yes** | Same as Vercel |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Public | No | Same as Vercel |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public | For payments | Razorpay **key id** only, never the secret |
| `FIREBASE_PROJECT_ID` | Server | **Yes** | |
| `FIREBASE_CLIENT_EMAIL` | Server, sensitive | **Yes** | From the service-account JSON |
| `FIREBASE_PRIVATE_KEY` | **Secret** | **Yes** | The `private_key` value. Either real line breaks or `\n` sequences work |
| `APP_URL` | Server | Recommended | Base of every e-mail link. Staging: the Amplify URL, e.g. `https://main.d1abc.amplifyapp.com`. Production: `https://gymos.app` (also the default when unset) |
| `EMAIL_FROM` | Server | Recommended | Same value as on Vercel |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER` | Server | For e-mail via SMTP | **`SMTP_PORT` must be 465 or 587, not 25**: AWS compute blocks outbound port 25 |
| `SMTP_PASS` | **Secret** | For e-mail via SMTP | |
| `RESEND_API_KEY` | **Secret** | Alternative to SMTP | Not set on Vercel today |
| `SUPPORT_EMAIL` | Server | No | Defaults to `support@gymos.app` |
| `RAZORPAY_KEY_SECRET` | **Secret** | For payments | Never give it a `NEXT_PUBLIC_` name (the build refuses) |
| `RAZORPAY_WEBHOOK_SECRET` | **Secret** | For payments | Must match the webhook secret in the Razorpay dashboard |
| `TWILIO_ACCOUNT_SID` | Server | For SMS | |
| `TWILIO_AUTH_TOKEN` | **Secret** | For SMS | |
| `TWILIO_MESSAGING_SERVICE_SID` or `TWILIO_PHONE_NUMBER` | Server | For SMS | |
| `CRON_SECRET` | **Secret** | **Yes** for the daily job | Use the same value as Vercel, or a new random one — but then use the new one in GitHub (section 6) too |
| `FIREBASE_WEBHOOK_SECRET` | **Secret** | For account-deletion cleanup | Must equal the Cloud Function's `BGM_WEBHOOK_SECRET` |

Do **not** set `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST` or `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST`; they are for local tests only. Don't add `NODE_ENV` either; the build sets it.

Amplify lets a variable apply to all branches or be overridden per branch. Use an override when staging and production need different values, such as `APP_URL`.

After the first deploy, **Super Admin → System Health** lists any variable the running server can't see, by name. That is the check that the build step worked.

---

## 6. Daily job (replaces Vercel Cron)

Amplify Hosting has no scheduler. The daily job (`/api/cron/subscriptions`) sends reminders and closes abandoned sessions, and it must be called once a day with `Authorization: Bearer <CRON_SECRET>`.

**Recommended: the GitHub Actions workflow in this branch** (`.github/workflows/daily-cron.yml`). It runs at 01:30 UTC (07:00 IST), the same time as `vercel.json`, waits up to 2 minutes for the job, and fails visibly if the job errors. It only runs from `main`, so it starts after the pull request is merged, and it **does nothing until you set `BGM_CRON_URL`**. That way it can't double up with Vercel by accident.

Why not EventBridge: an EventBridge API destination gives up on a request after **5 seconds** and then retries. This job takes longer than that once there are many gyms, so every run would count as failed and be retried.

The job is now safe to run twice in a day, so an overlap during the switch sends no duplicate reminders.

---

## 7. AWS Console — exact steps

Do these in order. Steps 1–6 create a staging copy and change nothing for current users.

1. **Region.** In the AWS console, pick **Asia Pacific (Mumbai) ap-south-1**, close to your users. If your Firestore database is in a different region (Firebase console → Project settings → General → Default GCP resource location), the region nearest to it is equally fine.
2. **Create the app.** Amplify console → **Create new app** → **GitHub** → authorise → repository **rijul-12/GYM-OS-3**, branch **`claude/bgm-production-readiness-kzs130`** for staging (`main` doesn't contain these changes until the pull request is merged).
3. **Build settings.** Amplify detects `amplify.yml` in the repository; leave the console build settings as detected. Framework should show **Next.js – SSR** (platform `WEB_COMPUTE`). Do not set a monorepo root.
4. **Service role.** Choose **Create and use a new service role**. It includes the CloudWatch Logs permissions that server logs need.
5. **Environment variables.** Go to **Hosting → Environment variables → Manage variables** and add everything from section 5. If the console offers an environment-variables section while creating the app, you can add them there instead. Use **Actions → Add variable override** for values that differ per branch, such as `APP_URL`. The first build fails with "BGM: environment check failed" if they aren't set yet; that's expected and harmless. Set `APP_URL` to the staging URL once the first deploy shows it, then redeploy.
6. **Save and deploy.** If the build fails at "BGM: environment check failed", the log names the missing or bad variable. Fix it and redeploy.
7. **Logs.** Server-side errors go to **Amazon CloudWatch Logs** in your account; the service role from step 4 has the permissions this needs. Open CloudWatch → Log groups and find the one named after your Amplify app.
8. **Optional: restrict the staging URL.** **Hosting → Access control → Manage access** can put a username and password on the branch while you test.

Firebase, Razorpay and GitHub steps for staging are in section 8.

---

## 8. Firebase and third-party configuration

**Firebase (no change to the project, database or rules):**

- **Browser API key restrictions — check this.** Google Cloud console → APIs & Services → Credentials → the "Browser key" used as `NEXT_PUBLIC_FIREBASE_API_KEY`. If **Application restrictions** is set to *Websites*, add the staging URL (`https://*.amplifyapp.com/*` or the exact URL) and keep `https://gymos.app/*`. Otherwise every sign-in on Amplify fails with an API-key error.
- **Authorized domains** (Firebase console → Authentication → Settings): BGM signs in with email and password only, and its reset and verification links open on BGM's own domain, so this list is **not needed** for sign-in. Adding the Amplify URL is harmless.
- **Firestore / Storage rules, indexes, Cloud Function:** unchanged by the move. The Cloud Function posts account deletions to `BGM_APP_URL`, default `https://gymos.app`, so it follows the domain automatically when DNS moves. Don't point it at staging.

**Razorpay:**
- Checkout runs in the browser and works on any domain.
- The webhook URL `https://gymos.app/api/webhooks/razorpay` stays the same; it moves with DNS.
- To test payments on staging, add a **test-mode** webhook in the Razorpay dashboard pointing at `https://<staging-url>/api/webhooks/razorpay`, using the same secret as `RAZORPAY_WEBHOOK_SECRET` on staging.

**E-mail:** links use `APP_URL`. Set it per branch (section 5) or staging e-mails will point at gymos.app.

**SMS (Twilio):** HTTPS API, no host-specific settings.

**QR codes:** printed QR codes encode `https://gymos.app/checkin/<code>`, so they keep working when the domain moves. On staging, test with the staging URL instead.

**Remaining Vercel references in code:** comments only, plus the privacy page's "hosted on Vercel" line. No code calls Vercel or uses `*.vercel.app` URLs.

---

## 9. Domain: gymos.app (no DNS change made)

gymos.app isn't attached to either Vercel project, and I couldn't see who serves it today or where its DNS is managed. **Find that out before production day.**

When you are ready to switch, after staging passes section 10:

1. Amplify console → **Hosting → Custom domains → Add domain** → `gymos.app`.
2. If your DNS isn't Route 53, choose **Manual configuration** and pick **Amplify managed certificate**. By default Amplify adds `gymos.app` and `www.gymos.app`, with the root redirecting to `www`. If gymos.app (no www) should stay the main address, change the redirect under **Rewrites and redirects**.
3. **Actions → View DNS records.** Add at your DNS provider:
   - **Certificate verification:** a CNAME like `_c3e2d7…` → `_cjhw….acm-validations.aws`. Add it *straight away*: AWS checks less and less often over time, and a late record can leave the domain stuck in "Pending verification".
   - **www:** CNAME `www` → `dxxxxxxxx.cloudfront.net` (shown in the console).
   - **Root (gymos.app):** an **ANAME / ALIAS** record → the same CloudFront host. A plain CNAME is not allowed at the root; if your provider has no ANAME/ALIAS or CNAME flattening, AWS recommends moving DNS to Route 53.
4. AWS recommends updating the www and root records **only after the domain shows AVAILABLE** when the site has live traffic. The certificate record can go in first without affecting visitors.
5. Verification and propagation can take **up to 48 hours**. Keep the certificate CNAME in place permanently; the certificate renews every 13 months only while it exists.

Before changing the root/www records, lower their TTL (for example to 300 seconds) a day ahead. Then switching back is fast.

---

## 10. Tests and results

Run in this environment (no AWS account):

| Test | Result |
|---|---|
| Unit tests (`npm test`) | **27/27 pass** (21 existing + 6 new hosting tests) |
| Lint | Clean |
| `amplify.yml` build steps run locally on Node 22.23 | Passed: settings step wrote 18 variables, `next build` succeeded |
| Server started with **no** environment except the three emulator addresses (settings only from `.env.production`) | Settings were read: the daily job answered 401 without the secret, not "not configured" |
| Pages send `Cache-Control: private, no-cache, no-store` | Confirmed on `/` and `/login`; `/dashboard` and `/portal` redirect to `/login` when signed out |
| Core flows suite against that server | **33/33** |
| Trainer suite | Pass (2 runs, after the redirect-wait fix) |
| Razorpay webhook suite | **11/11** |
| Lifecycle suite (renewals, import, e-mail links, Super Admin) | **24/24** |
| Screen sizes, all four portals | **446 checks, 0 problems** |
| 20 simulated devices | **20/20 personas, 35/35 steps**, 0 page errors |
| Daily job called twice for a gym 7 days from trial end | **1** reminder recorded (marker saved) |
| Settings script with multi-line key, `$`, quotes, `#`, backslashes; missing key; secret with `NEXT_PUBLIC_` name; changed value | Round trip exact; failures stop the build and name the variable; values never printed |

**Not tested — needs the real Amplify deployment:**

- Amplify build image, Node switch and artifact upload.
- Server Actions, middleware, streaming fallback, 4 MB uploads and security headers on Amplify compute.
- The client IP header that actually arrives.
- Real Firebase, Razorpay, e-mail and SMS from AWS.
- Custom domain and certificate.
- The GitHub Actions schedule.

**After the first staging deploy, check in this order:**

1. Super Admin → System Health: every row green except intentionally unset ones; "Client IP for rate limiting" shows **your** IP, ideally read from `cloudfront-viewer-address`.
2. Register a test gym, sign in and out, then open `/dashboard` while signed out (must go to `/login`).
3. Upload a profile photo (owner and member).
4. Add a member, approve, open `/checkin/<code>` on a phone, check in, complete the session; Live Traffic goes up then down.
5. Password reset e-mail arrives, and its link opens on the staging URL.
6. Razorpay test payment with the staging test-mode webhook; the payment shows as verified.
7. Import a CSV of a few hundred rows.
8. Run the daily job once by hand: GitHub → Actions → Daily BGM job → Run workflow (with `BGM_CRON_URL` pointing at staging), or `curl -H "Authorization: Bearer $CRON_SECRET" https://<staging-url>/api/cron/subscriptions`.
9. Response headers include `X-Frame-Options` and `Strict-Transport-Security` (`curl -I https://<staging-url>/`).

Delete the test gym from Super Admin afterwards. **Staging uses your real Firebase project**, as the Vercel preview does today.

---

## 11. Production cut-over (needs your explicit go-ahead)

1. Merge the pull request into `main` (Vercel production updates as today).
2. In Amplify, connect branch **`main`**, set the production variables (`APP_URL=https://gymos.app`), deploy, and repeat section 10 on its `amplifyapp.com` URL.
3. Add `gymos.app` (section 9) and move DNS.
4. Once gymos.app serves Amplify: in GitHub set `BGM_CRON_URL=https://gymos.app/api/cron/subscriptions` and secret `BGM_CRON_SECRET`, then turn off the Vercel cron (Vercel → project → Settings → Cron Jobs → Disable). `vercel.json` stays in the repo.
5. Update the privacy page's hosting provider line to AWS.
6. Keep Vercel running, unchanged, for at least two weeks.

## 12. Rollback

- **Before DNS moves:** nothing to roll back; users are still on the current host. Delete the Amplify app if you abandon the move.
- **After DNS moves:** point the gymos.app root and www records back to their previous values (note them before step 3). With a low TTL, users return within minutes. Firebase data is shared, so nothing needs copying back.
  - If you already turned off the Vercel cron, turn it back on and clear `BGM_CRON_URL` in GitHub.
  - The reminder fix means one day with both running sends no duplicates.
- **Code:** every change in this branch also works on Vercel. To undo it, revert the commit; nothing in Firestore depends on it. The only new field is `gym_subscriptions.lastOwnerReminder`, which is harmless if left.

## 13. Known limitations

- Not deployed or tested on AWS (no account access). The "verify" items in sections 2 and 10 are open until the first staging deploy.
- Server secrets sit in the deployment artifact (`.env.production`), as AWS's documented method requires on classic Amplify Hosting. The new AWS Amplify avoids this.
- No streaming on classic Amplify: no loading skeletons on first page load.
- The 4 MB upload limit is not documented for classic Amplify.
- Who serves gymos.app today, and where its DNS is managed, is unknown from here.
