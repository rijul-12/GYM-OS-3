# BGM payments: setup guide (plain language)

BGM has two separate payment flows:

- **Gyms pay BGM** (subscription): uses BGM's own Razorpay account.
- **Members pay their gym**: each gym uses its own Razorpay account, or UPI, a QR image, bank transfer or a payment link.

## A. One-time setup by BGM (in AWS Amplify)

1. Make a long random password: 40+ letters and numbers, no spaces. Keep it safe and **never change it**. If it changes, every gym has to reconnect Razorpay.
2. In AWS: Amplify → app → **Environment variables** → **Add** → **Manual**.
   - Key: `PAYMENT_KEYS_SECRET`
   - Value: the password
   - Tick **Secret**
   - Tick **both** environments (production and preview). They share one database, so the value must be the same on both.
3. Save. The test site only picks it up on its next build, which starts when new code is pushed. The Redeploy button does not work for preview.
4. Never set `RAZORPAY_API_BASE_FOR_TESTS` in AWS. It is for automated tests only.
5. Things we learned:
   - Fewer than 32 characters counts as **missing**. Owners then see "Not available yet", and Super Admin → System Health says "too short".
   - Don't edit or delete the variable while a deployment is running. That build can fail before it starts. If it does, wait for it to end, then build again.
   - After any change to a variable, the site needs a **new build** before it sees the change.

## B. A gym connects its own Razorpay (owner, in BGM)

1. Create an account at razorpay.com. Test mode works without KYC. Live mode needs KYC with the gym's bank details.
2. In Razorpay, go to **Account & Settings → API Keys → Generate Key**. Copy the Key ID (`rzp_test_…` or `rzp_live_…`) and the Key Secret, which Razorpay shows only once.
3. In BGM, go to **Settings → Member payments → Connect Razorpay**, paste both, then click **Check and connect**.
4. Optional but recommended: **Set up webhook**. In Razorpay, go to **Webhooks → Add new webhook** and do the following:
   - Use the URL BGM shows.
   - Make up a secret.
   - Tick `payment.captured`, `payment.failed` and `refund.processed`.
   - Paste the same secret into BGM.

## C. Trying it with fake money

Sign in as a member who owes money, open **Payments** and tap **Pay**. In Razorpay's test window, pay by UPI with `success@razorpay` (or `failure@razorpay` to see a failure). The balance should go to ₹0.

Use a separate browser or an incognito window for the member, so the owner and member logins don't mix.

## D. BGM's own Razorpay (gyms paying BGM)

This needs no AWS settings. Sign in as **Super Admin**, then go to **Settings → Subscription payments (Razorpay) → Connect Razorpay**:

1. In BGM's Razorpay account, go to **Account & Settings → API Keys** and generate a key. Use **Test mode** first.
2. Paste the Key ID and Key Secret, then click **Check and connect**. BGM checks the keys with Razorpay, then stores the secret encrypted with `PAYMENT_KEYS_SECRET`. It is never shown again.
3. Optional: in Razorpay, open **Webhooks → Add new webhook** with the URL `https://<site>/api/webhooks/razorpay`, tick payment.captured, payment.failed and refund.processed, and paste the same secret in BGM.

Both sites share one database, so keys connected on the test site also apply to the real site. When BGM's KYC is done, use **Change keys** to switch to the live keys.

Keys saved here take priority. The old AWS variables (`NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) still work as a fallback when nothing is saved, but they are not needed.

## E. Settings in AWS Amplify today (1 Jan 2027)

All 11 are needed:

- `APP_URL`: set separately for production and preview.
- `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`
- `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_APP_ID` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `PAYMENT_KEYS_SECRET`
- `SMTP_HOST`, `SMTP_PASS` and `SMTP_USER`

BGM works out `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` and `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` from the project id, so those two are not set. This keeps the total under AWS's 4 KB limit, which also counts the variables AWS adds for its built-in backend.

BGM's own Razorpay keys are entered in Super Admin (section D), not in AWS, so the 11 above are all AWS needs. If a future feature needs more room, the unused Amplify backend (Database feature) takes space and can be removed. BGM keeps all its data in Firebase, but removal can't be undone, so check AWS's steps first.

## F. Razorpay website check (before live payments)

Razorpay checks the website before it allows live payments. BGM has every page it asks for:

| Razorpay asks for | BGM page |
|---|---|
| Contact Us | `/contact` |
| Privacy Policy | `/privacy` |
| Terms & Conditions | `/terms` |
| Cancellation & Refund Policy | `/refund` |
| Shipping & Delivery Policy | `/shipping` |

1. In BGM, as Super Admin, go to **Settings → Business details** and fill in the name, address, phone and e-mail exactly as in your Razorpay KYC. They appear on the Contact page and at the bottom of every policy page.
2. In Razorpay, go to **Account & Settings → Business website details → Update now** and paste each page's full address, e.g. `https://gym-os-3.amplify.app/contact`.
