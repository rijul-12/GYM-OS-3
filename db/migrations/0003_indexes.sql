-- Indexes matching the remaining Firestore composite indexes (firestore.indexes.json).
begin;
set search_path = bgm, public;
create index if not exists attendance_member_history on attendance_sessions (member_id, check_in_at desc);
create index if not exists member_tx_member_status on member_transactions (member_id, status);
create index if not exists members_biometric on members (gym_id, biometric_id) where biometric_id is not null;
create index if not exists members_plan on members (gym_id, plan_id);
create index if not exists trainers_email on trainers (gym_id, lower(email::text));
create index if not exists api_settings_secret on gym_api_settings (secret_hash) where is_active;
commit;
