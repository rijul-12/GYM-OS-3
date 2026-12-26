# BGM — Best Gym Manager

*Your gym runs. BGM handles the rest.*

Gym management SaaS for gym owners, trainers and members: memberships, QR attendance, live gym traffic and workout demand, trainers, payments (Razorpay and owner-verified UPI), member import, notifications and analytics.

Production: https://gymos.app

## Stack

Next.js 15 (App Router) · React 18 · Firebase Authentication · Cloud Firestore · Firebase Storage · Razorpay · Vercel.

All data access happens on the server through authorised Server Actions using the Firebase Admin SDK. The browser uses Firebase for sign-in only.

## Documentation

| File | Contents |
|---|---|
| `BGM_ARCHITECTURE.md` | How the system is built: structure, collections, auth, payments, attendance, deployment |
| `BGM_FINAL_PRODUCTION_REPORT.md` | **Start here**: readiness verdict, what changed, what is still open |
| `BGM_PRODUCTION_AUDIT.md` | Every issue found, with root cause, severity and status |
| `BGM_BUG_FIX_REPORT.md` | Root causes and fixes by workflow |
| `BGM_SECURITY_AUDIT.md` | Access-control model, security findings, residual risks |
| `BGM_TEST_REPORT.md` | Test suites, results and what was not tested |
| `BGM_DEVICE_TEST_REPORT.md` | 20 personas on 20 emulated devices: journeys, bugs found and fixed |
| `BGM_FINAL_MIGRATION_REPORT.md` | **Full AWS migration**: what is built, what remains, decisions needed. Links to the other `BGM_AWS_*` plans (architecture, schema, auth, data, security, live updates, cost, risks, tests, deployment, rollback) |
| `BGM_AWS_AMPLIFY_MIGRATION.md` | Moving hosting to the new AWS Amplify: compatibility, `amplify.jsonc`, plan limits, variables, DNS, rollback |
| `BGM_DEPLOYMENT_CHECKLIST.md` | Ordered launch steps, environment variables, rollback |

## Running locally

```bash
npm ci
cp .env.example .env.local   # fill in your Firebase project values
npm run dev
```

## Tests

```bash
npm test                     # domain logic, e-mail helpers, Server Action guard check; no services needed
```

End-to-end tests run a real browser against the Firebase emulators (never a real project):

```bash
# terminal 1 (needs Java; firebase-tools 15 works with Java 21, 16 needs Java 25)
npx firebase-tools@15.36.0 emulators:start --only auth,firestore,storage --project demo-bgm

# terminal 2
set -a; . tests/e2e/emulator.env; set +a
npx next build && npx next start -p 3100

# terminal 3
set -a; . tests/e2e/emulator.env; set +a
node tests/e2e/run.mjs          # 33 core flows
node tests/e2e/trainer.mjs      # trainer invitation, isolation, removal, session revocation
node tests/e2e/webhook.mjs      # Razorpay webhook: both flows, idempotency, refunds
node tests/e2e/lifecycle.mjs    # memberships, concurrency, XLSX, e-mail links (local SMTP sink), Super Admin
node tests/e2e/responsive.mjs   # every portal route at 320–430 px and 768 px
node tests/e2e/devices.mjs      # 20 personas on 20 emulated devices, real journeys (BGM_DEVICE_TEST_REPORT.md)
```

## Deployment

Vercel builds and serves the app (the new AWS Amplify is prepared as an alternative: `amplify.jsonc`, see `BGM_AWS_AMPLIFY_MIGRATION.md`). Firebase rules, indexes and the Auth-deletion function are deployed separately:

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage
firebase deploy --only functions
```

See `BGM_DEPLOYMENT_CHECKLIST.md` for the full launch checklist and the environment variables (`.env.example`).
