-- BGM on Amazon Aurora PostgreSQL — base schema.
-- Source: the 23 Firestore collections (see BGM_AWS_DATABASE_SCHEMA.md for the
-- field-by-field mapping). Every row keeps its Firestore document id as the
-- primary key, so gym ids (printed on QR codes), Razorpay order ids and links
-- keep working, and `source` keeps the original document for audit.
-- Money is stored in rupees as numeric(12,2), as the app uses it today; Razorpay
-- amounts are also kept in paise where Firestore had them.

begin;

create schema if not exists bgm;
set search_path = bgm, public;

create extension if not exists citext;

-- ---------------------------------------------------------------- identities
create table app_users (
  id               text primary key,                 -- Firebase uid (canonical, never changes)
  cognito_sub      text unique,                      -- set when the user first signs in on Cognito
  email            citext unique,
  email_verified   boolean not null default false,
  role             text not null check (role in ('super_admin','owner','trainer','member')),
  gym_id           text,                             -- fk added below (gyms references app_users)
  name             text,
  phone            text,
  photo_key        text,                             -- S3 key, never a public URL
  status           text not null default 'active' check (status in ('active','disabled','deleted')),
  created_at       timestamptz not null default now(),
  last_sign_in_at  timestamptz,
  migrated_at      timestamptz,                      -- when the password moved to Cognito
  source           jsonb                             -- Firebase Auth record + users/{uid} document
);

-- ---------------------------------------------------------------- gyms
create table gyms (
  id                 text primary key,               -- e.g. GYM-ABC-1234
  name               text not null,
  owner_user_id      text references app_users(id) on delete set null,
  email              citext,
  phone              text,
  owner_name         text,
  gym_type           text,
  city text, state text, country text, pin_code text,
  status             text not null check (status in ('Active','Pending','Suspended','Deleted')),
  gym_code           text not null unique,           -- current QR / join code; changes only on regeneration
  qr_created_at      timestamptz,
  qr_last_reset_at   timestamptz,
  capacity           integer check (capacity is null or capacity >= 0),
  created_at         timestamptz not null default now(),
  source             jsonb
);
alter table app_users add constraint app_users_gym_fk foreign key (gym_id) references gyms(id) on delete set null;
create index on app_users (gym_id);

create table gym_settings (
  gym_id                  text primary key references gyms(id) on delete cascade,
  timezone                text not null default 'Asia/Kolkata',
  currency                text not null default 'INR',
  building_capacity       integer check (building_capacity is null or building_capacity >= 0),
  facilities              jsonb not null default '[]',   -- owner-configured zones (+ capacity)
  equipment               jsonb,
  hours                   jsonb,
  branding                jsonb,                          -- colours, logo key (white-label)
  attendance_mode         text,
  auto_checkout           boolean not null default true,
  session_timeout_minutes integer not null default 240 check (session_timeout_minutes > 0),
  upi_enabled             boolean not null default false,
  upi_id                  text,
  upi_show_to_members     boolean not null default false,
  razorpay_enabled        boolean not null default false,
  onboarded               boolean not null default false,
  onboarded_at            timestamptz,
  updated_at              timestamptz not null default now(),
  source                  jsonb
);

create table gym_subscriptions (                       -- gym → BGM subscription state
  gym_id                 text primary key references gyms(id) on delete cascade,
  status                 text not null check (status in ('Trial','Active','Expired','Pending_Payment','Cancelled')),
  plan                   text,
  is_trial               boolean not null default false,
  trial_start_at         timestamptz,
  trial_end_at           timestamptz,
  expires_at             timestamptz,
  registration_fee_paid  boolean not null default false,
  last_payment_id        text,
  last_owner_reminder    text,                          -- makes the daily job safe to run twice
  cancelled_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  source                 jsonb
);

create table gym_api_settings (
  gym_id                text primary key references gyms(id) on delete cascade,
  secret_hash           text,
  secret_hint           text,
  secret_created_at     timestamptz,
  is_active             boolean not null default false,
  last_sms_campaign_at  timestamptz,
  source                jsonb
);

-- ---------------------------------------------------------------- people in a gym
create table plans (
  id          text primary key,
  gym_id      text not null references gyms(id) on delete cascade,
  name        text not null,
  price       numeric(12,2) not null check (price >= 0),
  cycle       text,
  features    jsonb not null default '[]',
  color       text,
  popular     boolean not null default false,
  created_at  timestamptz not null default now(),
  source      jsonb
);
create index on plans (gym_id);

create table trainers (
  id                 text primary key,
  gym_id             text not null references gyms(id) on delete cascade,
  user_id            text references app_users(id) on delete set null,
  status             text not null check (status in ('Invited','Pending','Active','Suspended')),
  name               text not null,
  email              citext,
  phone              text,
  specialization     text,
  experience         text,
  salary             numeric(12,2),
  photo_key          text,
  invite_token_hash  text,
  invite_expires_at  timestamptz,
  created_by         text,
  created_at         timestamptz not null default now(),
  source             jsonb
);
create index on trainers (gym_id);
create unique index trainers_one_per_login on trainers (gym_id, user_id) where user_id is not null;

create table import_batches (
  id             text primary key,                     -- importBatchId
  gym_id         text not null references gyms(id) on delete cascade,
  file_name      text,
  file_key       text,                                 -- S3 key of the uploaded file, if kept
  status         text not null,
  total_rows     integer not null default 0,
  success_count  integer not null default 0,
  error_count    integer not null default 0,
  skipped_count  integer not null default 0,
  warning_count  integer not null default 0,
  failures       jsonb not null default '[]',          -- per-row errors (downloadable report)
  created_by     text,
  created_by_email citext,
  created_at     timestamptz not null default now(),
  completed_at   timestamptz,
  source         jsonb
);
create index on import_batches (gym_id, created_at desc);

create table members (
  id                 text primary key,
  gym_id             text not null references gyms(id) on delete cascade,
  user_id            text references app_users(id) on delete set null,   -- authUid; null until the member has a login
  name               text not null,
  email              citext,
  phone              text,
  gender text, dob date, address text, emergency_contact text, medical_notes text,
  goal text, height text, weight text, preferred_time text,
  plan_id            text references plans(id) on delete set null,
  plan_name          text,
  status             text not null,                    -- stored administrative status
  start_date         date,
  expiry_date        date,
  fee                numeric(12,2),
  paid               numeric(12,2),
  outstanding        numeric(12,2) not null default 0 check (outstanding >= 0),
  payment_status     text,
  payment_method     text,
  trainer_id         text references trainers(id) on delete set null,     -- removing a trainer never deletes members
  no_fixed_schedule  boolean not null default false,
  photo_key          text,
  biometric_id       text,
  import_batch_id    text references import_batches(id) on delete set null,
  source_system      text,
  created_by         text,
  approved_by        text,
  approved_at        timestamptz,
  status_changed_at  timestamptz,
  last_check_in_at   timestamptz,
  last_payment_at    timestamptz,
  created_at         timestamptz not null default now(),
  source             jsonb
);
create index on members (gym_id, status);
create index on members (gym_id, expiry_date);
create index on members (trainer_id);
create index on members (gym_id, lower(email::text));
create index on members (gym_id, phone);
create unique index members_one_per_login on members (gym_id, user_id) where user_id is not null;

create table member_workout_plan (                     -- weekly schedule; several groups per day
  member_id     text not null references members(id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  muscle_group  text not null,
  primary key (member_id, weekday, muscle_group)
);

-- ---------------------------------------------------------------- attendance
create table attendance_sessions (
  id              text primary key,
  gym_id          text not null references gyms(id) on delete cascade,
  member_id       text references members(id) on delete cascade,
  member_name     text,                                -- snapshot for history
  check_in_at     timestamptz not null,
  check_out_at    timestamptz,                         -- null while the session is live
  status          text not null,
  method          text,
  method_out      text,
  planned_groups  text[] not null default '{}',
  actual_groups   text[] not null default '{}',
  idempotency_key text,
  source          jsonb,
  check (check_out_at is null or check_out_at >= check_in_at)
);
-- One live session per member: a second check-in (double tap, retry, two phones) fails in the database itself.
create unique index attendance_one_live_session on attendance_sessions (member_id) where check_out_at is null;
create unique index attendance_idempotency on attendance_sessions (gym_id, idempotency_key) where idempotency_key is not null;
create index on attendance_sessions (gym_id, check_in_at desc);
create index attendance_live on attendance_sessions (gym_id) where check_out_at is null;

-- ---------------------------------------------------------------- money
create table member_transactions (                     -- member → gym ledger
  id                   text primary key,               -- auto id, or the Razorpay order id
  gym_id               text not null references gyms(id) on delete restrict,
  member_id            text references members(id) on delete set null,   -- history survives member deletion
  member_name          text,
  amount               numeric(12,2) not null check (amount >= 0),
  amount_paise         bigint,
  method               text,
  type                 text,
  source               text,
  status               text not null check (status in ('CREATED','PENDING_VERIFICATION','PAID','REJECTED','FAILED','REFUNDED')),
  note                 text,
  utr                  text,
  razorpay_order_id    text unique,
  razorpay_payment_id  text unique,
  recorded_by          text,
  resolved_by          text,
  resolved_at          timestamptz,
  refunded_at          timestamptz,
  refund_reason        text,
  import_batch_id      text references import_batches(id) on delete set null,
  imported             boolean not null default false,
  member_deleted       boolean not null default false,
  created_at           timestamptz not null default now(),
  source_doc           jsonb
);
create index on member_transactions (gym_id, created_at desc);
create index on member_transactions (member_id);

create table platform_payment_orders (                 -- gym → BGM Razorpay orders (payment_logs)
  id                       text primary key,           -- Razorpay order id
  gym_id                   text not null references gyms(id) on delete restrict,
  amount                   numeric(12,2) not null,
  amount_paise             bigint,
  plan                     text,
  includes_registration_fee boolean not null default false,
  status                   text not null,
  payment_id               text,
  failure_reason           text,
  created_at               timestamptz not null default now(),
  captured_at              timestamptz,
  failed_at                timestamptz,
  source                   jsonb
);

create table platform_payments (                       -- gym → BGM captured payments (transactions)
  id           text primary key,                       -- Razorpay payment id
  gym_id       text not null references gyms(id) on delete restrict,
  order_id     text,
  amount       numeric(12,2) not null,
  currency     text not null default 'INR',
  plan         text,
  method       text,
  source_kind  text,
  status       text not null,
  verified_at  timestamptz,
  source       jsonb
);
create index on platform_payments (gym_id);

create table subscription_requests (                   -- manual gym → BGM payment claims
  id           text primary key,
  gym_id       text not null references gyms(id) on delete cascade,
  status       text not null,
  details      jsonb not null default '{}',
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  text,
  source       jsonb
);

-- ---------------------------------------------------------------- notifications
create table notifications (
  id                text primary key,
  gym_id            text references gyms(id) on delete cascade,     -- null = platform-wide
  target_role       text not null,
  target_user_id    text references app_users(id) on delete cascade,
  target_member_id  text references members(id) on delete cascade,
  target_email      citext,
  title             text not null,
  message           text,
  url               text,
  created_at        timestamptz not null default now(),
  source            jsonb
);
create index on notifications (gym_id, target_role, created_at desc);
create index on notifications (target_user_id, created_at desc);

create table notification_reads (                      -- replaces the readBy[] array
  notification_id  text not null references notifications(id) on delete cascade,
  user_id          text not null references app_users(id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- ---------------------------------------------------------------- files (Firebase Storage → S3)
create table files (
  s3_key         text primary key,                     -- e.g. avatars/<uid>/<file>
  owner_user_id  text references app_users(id) on delete cascade,
  gym_id         text references gyms(id) on delete cascade,
  kind           text not null,                        -- avatar | logo | import | other
  content_type   text,
  size_bytes     bigint,
  md5            text,
  legacy_path    text unique,                          -- the Firebase Storage object name
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- platform and logs
create table platform_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  text
);

create table platform_announcements (
  id          text primary key,
  gym_id      text references gyms(id) on delete set null,
  title       text not null,
  message     text,
  recipients  integer,
  sent_by     text,
  sent_at     timestamptz not null default now(),
  source      jsonb
);

create table user_settings (
  user_id     text primary key references app_users(id) on delete cascade,
  settings    jsonb not null default '{}',
  updated_at  timestamptz not null default now()
);

create table gym_feedback (
  id           text primary key,
  gym_id       text references gyms(id) on delete set null,
  user_id      text references app_users(id) on delete set null,
  role         text,
  category     text,
  email        citext,
  page         text,
  text         text,
  status       text,
  resolved_at  timestamptz,
  resolved_by  text,
  created_at   timestamptz not null default now(),
  source       jsonb
);

create table sms_logs (
  id               text primary key,
  gym_id           text references gyms(id) on delete cascade,
  recipient_id     text,
  recipient_phone  text,
  message_type     text,
  provider_status  text,
  provider_error   text,
  gateway_id       text,
  created_at       timestamptz not null default now(),
  source           jsonb
);

create table activity_logs (                           -- gym_activity_logs
  id          text primary key,
  gym_id      text references gyms(id) on delete cascade,
  details     jsonb not null,
  created_at  timestamptz not null default now()
);

create table audit_logs (                              -- append-only; see 0002 for grants
  id             text primary key,
  gym_id         text,                                 -- kept after the gym is deleted (no fk on purpose)
  action         text not null,
  actor_user_id  text,
  actor_role     text,
  details        jsonb not null default '{}',
  created_at     timestamptz not null default now()
);
create index on audit_logs (gym_id, created_at desc);

create table rate_limits (
  key           text primary key,
  action        text,
  window_start  bigint not null,
  count         integer not null default 0,
  expires_at    timestamptz not null
);

create table idempotency_keys (                        -- webhooks and other retried requests
  key         text primary key,
  scope       text not null,
  result      jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- migration bookkeeping
create table migration_runs (
  id           bigserial primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  source_manifest jsonb,
  counts       jsonb,
  checks       jsonb
);

commit;
