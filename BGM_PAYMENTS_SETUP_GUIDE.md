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

In AWS, add the following for production and preview:

| Key | Secret? | Value |
|---|---|---|
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | No | BGM's Key ID |
| `RAZORPAY_KEY_SECRET` | **Yes** | BGM's Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | **Yes** | The secret typed in Razorpay's webhook settings |

Use test keys on preview and live keys on production. The webhook URL is `https://<site>/api/webhooks/razorpay`.
