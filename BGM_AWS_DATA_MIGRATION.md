# BGM on AWS — Data migration (Firestore and Storage → Aurora and S3)

Status: **pipeline written and rehearsed end to end on test data from the Firebase emulators.** Not run on real data. Firebase is read, never written or deleted.

## Tools

| Step | Tool | What it does |
|---|---|---|
| 1–2 Export + inventory | `migration/aws/export-firebase.mjs <dir>` | Reads every Firestore collection (and any subcollection), every Auth user and the list of Storage objects into JSON-lines files + `_manifest.json` with counts. Read-only |
| 3–5 Transform + import | `migration/aws/import-to-postgres.mjs <dir>` | Maps each collection to the schema, fixes nothing silently, writes everything in **one transaction** as upserts keyed by Firestore id |
| 6–10 Validate | same script, before commit | Counts per table, money per gym and status, total dues, platform payments, photo references, identity mapping, one live session per member, id digest. **Any failed check rolls the whole import back** |
| Files | `aws s3 sync` from a Storage export (deployment guide §7) | Object paths are kept as S3 keys, so `files.s3_key` = old path |

Every run is recorded in `bgm.migration_runs` with the source manifest, counts and check results.

## What the import does with imperfect data

| Case | Handling |
|---|---|
| Reference to a missing row (deleted trainer, plan, member) | reference cleared, row kept, listed in `_import_report.json` |
| History of a deleted gym (payments, subscription) | kept under a placeholder gym with status `Deleted` |
| Invalid date | cleared, listed |
| Unknown status | mapped to a safe value (gym → Pending, payment → PENDING_VERIFICATION), listed |
| Two open sessions for one member | newest kept open, others closed at check-in time, listed |
| Possible duplicate members (same e-mail/phone in a gym) | **listed only**; never merged automatically |
| Short-lived rate-limit counters | not migrated |
| Every original document | stored in `source` on its row |

## Rehearsal (26 Dec 2026, test data)

The app ran on Firebase emulators. All test suites ran against it to create realistic data: registrations, members, imports, check-ins, payments, a deleted gym and deleted members. Then:

| Step | Result |
|---|---|
| Export | 17 collections, 32 Auth users, 4 Storage objects |
| Import into a fresh PostgreSQL 16 with the schema | **ok**: every check passed |
| Rows | 32 users, 10 gyms (9 + 1 placeholder for a deleted gym), 38 members, 25 schedule rows, 5 sessions, 16 member payments, 3 platform payment rows, 23 notifications, 31 audit entries, 4 files |
| Money | member payments per gym and status, platform payments, total dues: **equal** in source and target |
| Warnings | 4: payments of deleted members kept, member link cleared |
| Second run on the same export | ok; **row counts unchanged** (idempotent) |
| Multi-group schedule | e.g. Saturday: Chest + Back, both kept |

Not covered by the rehearsal: collections the test suites never write (`gym_api_settings`, `user_settings`, `subscription_requests`, `gym_feedback`, `sms_logs`, `gym_activity_logs`). Their mapping is written from the code but not exercised. Real production data will also hold shapes the tests never produced; the first staging run on a production copy is where those show up.

## The real migration, step by step

1. **Back up first.** Run a Firestore managed export to a Cloud Storage bucket (`gcloud firestore export gs://…`). Copy the Storage bucket. Keep both until the stability period ends.
2. **Export** with `export-firebase.mjs` using a read-only service account.
3. **Stage.** Import into the **staging** database. Read `_import_report.json` with the founder: duplicates, placeholders, cleared references.
4. **Files.** `gsutil -m rsync -r gs://<firebase-bucket> ./files`, then `aws s3 sync ./files s3://<FilesBucket>/`. Compare object counts and total size with `_storage_objects.jsonl`.
5. **End-to-end.** Run the app (once it's ported) against staging. Sign in as one user per role through the migration trigger. Run the test suites.
6. **Rehearse the cutover** on staging and time it (see `BGM_AWS_ROLLBACK_PLAN.md`).
7. **Cutover.** Freeze writes on Firebase (maintenance mode). Run a final export and import into production; it is the same command, and upserts make it safe. Validate, switch DNS, unfreeze on AWS.

**Never** run the import against production before cutover, and never delete Firebase data as part of this work.

## Deletion on AWS (replaces the Firebase Auth trigger)

Cognito has no "user deleted" event, so deletion is started by the app (the user's own request, an owner removing someone, or Super Admin). It then runs as one database transaction plus S3 deletes:

| Role | Removed | Kept (retention) |
|---|---|---|
| Member | member row, schedule, sessions, notifications to them, read markers, photo (S3), login (Cognito) | payments (`member_id` cleared, name snapshot kept), audit entries |
| Trainer | trainer row, photo, login; members are **unassigned**, never deleted | audit entries |
| Owner | everything the gym owns except money and audit (members, trainers, plans, sessions, settings, notifications, imports), all its members' and trainers' logins and photos; the gym row itself is **anonymised** (name, contact, address cleared) and set to `Deleted` | gym → BGM payments, member payments, audit entries, under the anonymised gym row. The schema enforces this: payments block deleting a gym row (`on delete restrict`) |
| Super Admin | refused by the app; done only by another Super Admin through the documented procedure | — |

Retention: financial records and the audit log are kept for **8 years** (Indian accounting requirement; confirm with your accountant). Monthly backups are kept for the same period. This is stated in the privacy policy instead of a promise of complete erasure. Deletion is idempotent: running it twice finds nothing left to delete.
