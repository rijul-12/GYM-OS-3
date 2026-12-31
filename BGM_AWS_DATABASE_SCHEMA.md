# BGM on AWS — Database schema (Aurora PostgreSQL)

Files: `db/migrations/0001_schema.sql` (tables), `db/migrations/0002_security.sql` (roles, row-level security, grants), `0003_indexes.sql`, applied by `db/apply-migrations.mjs`. Tested on PostgreSQL 16.15 locally (`db/tests/`, 16/16 pass). Aurora will run 17.7.

## Principles

- **Every row keeps its Firestore document id as its primary key.** Gym ids are printed on QR codes, Razorpay order ids are member payment ids, and links in e-mails contain ids; none of them change.
- **Every gym-owned row has `gym_id`** with a foreign key to `gyms`, and row-level security on it.
- **`source` (jsonb) keeps the original Firestore document** for every migrated row, so no field is lost, including legacy fields from older app versions (`weeklySchedule`, `membershipExpiry`, `is_active`, …).
- **Money** stays in rupees as `numeric(12,2)`, as the app uses it today; Razorpay amounts are also kept in paise where Firestore had them.
- **Dates** that are calendar days (membership start/expiry, birthday) are `date`; moments are `timestamptz`. Firestore stored most of them as ISO strings.
- **History is protected by the schema**: deleting a member keeps their payments (`on delete set null`); payments and the audit log cannot be deleted by the app role at all.

## Collection → table mapping

| Firestore | PostgreSQL | Notes |
|---|---|---|
| Firebase Auth users + `users` | `app_users` | `id` = Firebase uid (canonical). `cognito_sub` filled on first AWS sign-in. Role from custom claims or profile |
| `gyms` | `gyms` | `gymName`/`name` → `name`; `gymCode` → `gym_code` (unique; the live QR code) |
| `gym_settings` | `gym_settings` | `widgets` → `facilities` (jsonb); colours/logo → `branding`; `att_timeout` → minutes |
| `gym_subscriptions` | `gym_subscriptions` | keyed by gym |
| `gym_api_settings` | `gym_api_settings` | hardware secret hash, SMS cool-down |
| `plans` | `plans` | |
| `trainers` | `trainers` | `uid` → `user_id`; one trainer record per login per gym |
| `members` | `members` + `member_workout_plan` | `authUid` → `user_id`; `trainer_id` → FK (set null when the trainer is removed); `schedule` map → **one row per weekday and muscle group** (several groups a day work); `noFixedSchedule` kept |
| `attendance` | `attendance_sessions` | `check_in_time`/`check_out_time` → timestamptz; `planned_workout`/`actual_workout` → text arrays. **One live session per member enforced by a unique index** |
| `member_transactions` | `member_transactions` | member → gym ledger; `order_id`/`payment_id` unique; statuses checked |
| `payment_logs` | `platform_payment_orders` | gym → BGM orders |
| `transactions` | `platform_payments` | gym → BGM captured payments |
| `subscription_requests` | `subscription_requests` | |
| `notifications` | `notifications` + `notification_reads` | `readBy[]` → one row per reader (unread counts become a join, not an array scan) |
| `import_batches` | `import_batches` | per-row failures kept as jsonb (the downloadable report) |
| `audit_logs` | `audit_logs` | append-only; no FK to gyms on purpose (survives gym deletion) |
| `platform_settings` | `platform_settings` | key/value |
| `platform_announcements`, `user_settings`, `gym_feedback`, `sms_logs`, `gym_activity_logs` | same names (`activity_logs`) | |
| `rate_limits` | `rate_limits` | **not migrated** (short-lived counters) |
| Storage objects | `files` | S3 key = Firebase object path; owner from metadata |
| — | `idempotency_keys`, `migration_runs` | new: webhook/retry bookkeeping; migration audit |

The full field-by-field mapping is the code in `migration/aws/import-to-postgres.mjs` (one block per collection), which is also what the rehearsal ran.

## Integrity rules the database now enforces

| Rule | How |
|---|---|
| No duplicate live check-in | partial unique index `attendance_one_live_session (member_id) where check_out_at is null` |
| Retried check-in requests are harmless | unique `(gym_id, idempotency_key)` |
| QR code is unique and changes only on regeneration | `gyms.gym_code unique` |
| One member / trainer record per login per gym | partial unique indexes on `(gym_id, user_id)` |
| A Razorpay payment is applied once | unique `razorpay_order_id`, `razorpay_payment_id` |
| Dues never negative; amounts never negative | check constraints |
| Check-out after check-in | check constraint |
| Removing a trainer never deletes members | `members.trainer_id … on delete set null` (tested) |
| Deleting a member keeps payment history | `member_transactions.member_id … on delete set null` (tested) |

Duplicate members (same e-mail or phone in one gym) are **reported** by the import, not blocked by a constraint: production data may already contain them, and merging people automatically is unsafe. Add a unique index once the report is clean.

## Row-level security (tenant isolation)

The server stays the main security check. RLS is a second wall in case a query forgets a filter. At the start of each transaction the server calls `bgm.set_request_context(user, role, gym, member, trainer)` with values from the verified session; the settings end with the transaction.

| Who | Sees / changes |
|---|---|
| Super Admin | everything (explicit role) |
| Owner | all rows of their own gym; nothing of other gyms |
| Trainer | their own trainer row; members assigned to them (read, limited update); those members' attendance; **no payments** |
| Member | their own member row, attendance, payments, notifications; their own trainer's row; gym settings and plans |
| Member, payments | may **create** only `CREATED` / `PENDING_VERIFICATION` for themself; can never set `PAID` |
| Anyone | `bgm.resolve_gym_code(code)` (gym id, name, status only) for sign-up and QR check-in; `bgm.live_counts(gym)` returns head-count and demand only for the caller's own gym |
| No context set | nothing |

Database roles: `bgm_app` (web app, RLS applies, cannot delete payments or audit logs), `bgm_worker` (webhooks, daily job, deletion, migration; bypasses RLS by design), each used through a login whose password lives in Secrets Manager.

## Occupancy and demand

`bgm.live_counts(gym)` takes each member's latest live session, counts **members once** for occupancy and **once per chosen muscle group** for demand. Finished sessions count for neither. Tested: 10 members choosing Chest + Shoulders plus one finished session → occupancy 10, Chest 10, Shoulders 10.

## Indexes

All 16 Firestore composite indexes in `firestore.indexes.json` have an equivalent (`0001` and `0003_indexes.sql`, checked one by one); the main ones are `members (gym_id, status)`, `(gym_id, expiry_date)`, `attendance_sessions (gym_id, check_in_at desc)`, a partial index on live sessions, `member_transactions (gym_id, created_at desc)`, and `notifications (gym_id, target_role, created_at desc)`.

## BGM Progress (workout log, personal bests)

Live today in Firestore; the planned PostgreSQL tables below keep the same fields. Weights are stored in **kg**, distance in **metres**, time in **seconds**; the unit a member typed is kept on each set for display only. Every member-owned row carries `memberId` and `gymId`; reads are server-side and filtered by both.

| Firestore collection | Planned table(s) | Key fields |
|---|---|---|
| `workout_sessions/{id}` | `workout_sessions`, `workout_entries`, `workout_sets` | `memberId`, `gymId`, `date` (gym-local YYYY-MM-DD), `entries[]` → `{entryId, exerciseId, exercise{name, category, type, loadMode}, note, sets[] → {id, weightKg, reps, addedKg, assistKg, durationSec, distanceM, rpe, warmup, unit}}`, `exerciseIds[]`, `version` (optimistic lock), `requestId` (create idempotency; also the doc id) |
| `personal_records/{memberId}__{exerciseId}` | `personal_records` (unique member + exercise) | current best per kind (`max_weight`, `reps_at_weight`, `e1rm`, `max_reps`, `min_assist`, `max_duration`, `max_distance`), each with `value`, `sessionId`, `setId`, `date` |
| `progress_achievements/{key}` | `progress_achievements` | one row per record broken: `kind`, `value`, `previous`, `sessionId`, `date`, `voided` (set when an edit or delete means it no longer stands; history is kept, never deleted on edit) |
| `progress_prefs/{memberId}` | `progress_prefs` | `weight` (kg/lb), `distance` (km/mi), `shareWithTrainer` (default false) |
| `exercises/{id}` | `exercises` | `scope` `global` (Super Admin) or `member` (custom, with `memberId` + `gymId`), name, category, equipment, type, loadMode, steps, tips, `archived` |
| `exercise_overrides/{builtinId}` | `exercise_overrides` | `hidden` for a built-in exercise (the 79 built-ins live in code, `lib/domain/progress/library.js`) |

Rules: personal bests are always recomputed from saved sets inside the same transaction as the save, edit or delete, so they cannot drift from the log. Queries use a single-field filter on `memberId`, so no new composite index is needed. Deleting a member removes all of the above for that member; deleting a gym removes the gym's rows; global exercises are kept. Owners have no read path to these collections; trainers read only through `getSharedMemberProgress`, which requires the member to be assigned to them **and** `shareWithTrainer = true`.

## Website Studio (gym websites and enquiries)

Every row carries `gymId`; public pages read only published versions, found through the address (slug), never from anything the browser sends.

| Firestore (today) | Target table | Notes |
|---|---|---|
| `gym_websites/{gymId}` | `gym_websites` | one per gym: `slug`, `previousSlugs[]` (old addresses forward to the new one), `templateId`, `status` (draft / live / unpublished), `draft` (JSON content), `draftVersion` (optimistic lock for autosave), `liveVersionId`, `liveNumber`, `versionCount`, `publishedAt` |
| `website_slugs/{slug}` | `website_slugs` | unique address → `gymId`; claimed and released in transactions, so two gyms can never hold one address |
| `website_versions/{id}` | `website_versions` | immutable published snapshots: `number`, `content`, `templateId`, `publishedAt`, `publishedBy`, `restoredFrom`. Roll back = publish an old snapshot again as a new version |
| `website_media/{id}` | `website_media` | uploaded images: `path` (`websites/{gymId}/…` in Storage), `url`, `width`, `height`, `alt`, `kind`; cannot be deleted while any draft or version uses it |
| `website_enquiries/{id}` | `website_enquiries` | visitor applications: `applicationId` (APP-XXXXXX), `type` (join / visit / contact), name, phone (E.164), email, plan snapshot (`planId`, `planName`, `planPrice`), `startDate`, `dob`, `message`, `status` (PENDING_REVIEW, CONTACTED, APPROVED, REJECTED, PAYMENT_PENDING, PAID, CONVERTED_TO_MEMBER), `memberId` once converted |
| `website_enquiry_notes/{id}` | `website_enquiry_notes` | owner-only internal notes: `enquiryId`, `text`, `createdBy`, `createdAt` |
| `website_enquiry_locks/{key}` | (unique index) | prevents the same phone submitting the same request twice within 10 minutes |
| `website_visits/{gymId}_{day}` | `website_visits` | daily page-view count only (`gymId`, `day`, `count`); no cookies, IPs or personal data; bots skipped |

Conversion uses the normal member creation (`members` + `member_transactions`); the member row is tagged `sourceSystem: 'website'`, `websiteApplicationId`, `websiteEnquiryId`. There is no separate member table for website sign-ups. Deleting a gym deletes all of the above and its `websites/{gymId}/` images; deleting a member deletes their enquiries.
