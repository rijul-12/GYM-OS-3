# BGM on AWS — Moving sign-in from Firebase Auth to Amazon Cognito

Status: **trigger written and unit-tested; Cognito pool defined in `infra/`. Not deployed. The app's sign-in code still uses Firebase.**

## Goal

Every existing owner, trainer, member and Super Admin keeps their account, e-mail and **password**. Nobody is asked to reset unless they want to.

## Why passwords can't simply be copied

- Firebase can export password hashes (modified scrypt) only with project-specific hash parameters, through the Firebase CLI.
- **Cognito does not import password hashes in any format.** Its CSV import creates users who must reset.

So hashes are not moved at all.

## How it works: migration at first sign-in

1. Cognito pool: e-mail is the username, case-insensitive. App client: `USER_PASSWORD_AUTH`, which the migration trigger needs in order to receive the password.
2. A user signs in on the AWS version of BGM. Cognito doesn't know them yet, so it calls `infra/lambda/cognito-migrate`.
3. The function sends the e-mail and password to Firebase's own sign-in endpoint (`accounts:signInWithPassword`), the same check the app performs today.
   - Wrong password, unknown e-mail, or a disabled user: the function returns the **same error** for all three, so accounts can't be probed.
   - Correct: Firebase returns the uid.
4. The function reads that uid's row in `app_users` (the migrated database). It refuses the sign-in if there is no row or the account is disabled.
5. It tells Cognito to create the user with:
   - status `CONFIRMED`
   - the same password
   - `custom:legacy_uid` = Firebase uid
   - `custom:role` and `custom:gym_id` from the database
   - no welcome e-mail
6. On its first session the app stores the Cognito `sub` in `app_users.cognito_sub`. After that, Cognito handles the user alone.

**Forgot password.** If the user isn't in Cognito yet, the trigger finds them in `app_users` by e-mail and creates them, so Cognito can send the reset code.

**Logs.** The function never logs e-mail addresses or passwords; this is tested.

## Mapping

| Firebase | Cognito / database |
|---|---|
| uid | `custom:legacy_uid` (immutable); `app_users.id` |
| email, emailVerified | `email`, `email_verified` = true (they proved the password) |
| custom claim `role` | `custom:role` (only the server can change it) + `app_users.role` (source of truth) |
| custom claim `gymCode` (= gym id) | `custom:gym_id` (only the server can change it) + `app_users.gym_id` |
| disabled | `app_users.status = 'disabled'`: migration refused |
| displayName, photoURL | `name`; photo → `app_users.photo_key` (S3) |
| session cookie `gymos_session` | Cognito tokens, held server-side in an httpOnly cookie (same pattern as today) |

The browser can **read** `custom:role` and `custom:gym_id` but cannot **write** them: the app client's write attributes exclude them. This is tested in `infra/test/stack.test.mjs`. AppSync Events channel rules rely on these two attributes.

## Workflows on Cognito

| Flow | How |
|---|---|
| Owner registration | server: `AdminCreateUser` (no Cognito e-mail) + database rows in one transaction; send BGM's own welcome e-mail via SES; roll back the Cognito user if the database step fails (same as today with Firebase) |
| Member / trainer by gym code | same, status `Pending` in the database until approved |
| Trainer invitation | unchanged: hashed single-use token in the database; on acceptance the server creates the Cognito user |
| E-mail verification | Cognito verification code, or BGM's link on `https://gymos.app/verify-email` calling `AdminUpdateUserAttributes` after checking a signed token |
| Password reset | Cognito `ForgotPassword` / `ConfirmForgotPassword`; e-mails sent from SES as `no-reply@gymos.app` |
| Sign-out | revoke the refresh token (`RevokeToken`), clear the cookie; Super Admin "sign out everywhere" = `AdminUserGlobalSignOut` |
| Suspend a gym or user | database status + `AdminDisableUser`; existing sessions are refused on the server's next check |
| Account deletion | app-initiated (Cognito has **no** "user deleted" trigger): cleanup job, then `AdminDeleteUser` (see `BGM_AWS_DATA_MIGRATION.md` §Deletion) |

## Users who never come back

Users who don't sign in during the transition stay in Firebase Auth only. Before Firebase is switched off:

1. Keep the trigger running for an agreed period, for example 90 days.
2. Then use `app_users` to create the remaining users in Cognito with **no password** (`AdminCreateUser`, `messageAction: SUPPRESS`).
3. Their first sign-in on AWS asks them to use "Forgot password". Tell them by e-mail before switching Firebase off.

The number of affected users is `select count(*) from bgm.app_users where cognito_sub is null`.

## Limits to know

- `USER_PASSWORD_AUTH` sends the password to Cognito over TLS instead of using SRP. That is required for migration. After the migration period you can switch the client to SRP.
- The Firebase web API key stays in Secrets Manager until the migration ends. It is a public key, but restrict it to the Identity Toolkit API in Google Cloud.
- Tests used mocked Firebase and database calls. The real Cognito → Lambda → Firebase path is unverified until staging. Test it there with one account per role.
