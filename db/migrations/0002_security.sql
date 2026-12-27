-- BGM — database roles, tenant isolation (row-level security) and grants.
--
-- The server (Next.js server actions on Amplify) remains the primary security
-- boundary: it verifies the Cognito session and checks role, gym and ownership
-- before every operation, exactly as it does today. Row-level security is a
-- second, independent wall: if a query forgets "where gym_id = ...", the
-- database still returns or changes only the caller's rows.
--
-- How the server identifies the caller to the database: at the start of each
-- transaction it calls bgm.set_request_context(...) with values taken from the
-- verified session (never from the browser). The settings last only for that
-- transaction. Anyone holding the bgm_app login could set any context, so RLS
-- protects against application bugs, not against a stolen database credential;
-- that credential lives only in AWS Secrets Manager and is used through the
-- RDS Data API with IAM permissions.
--
-- Roles:
--   bgm_owner  owns the schema; runs migrations. Not used by the app.
--   bgm_app    the web app. Row-level security applies. No delete on history.
--   bgm_worker background jobs that act for the platform (Razorpay webhooks,
--              the daily job, account deletion, imports, the data migration).
--              BYPASSRLS, because they work across gyms by design.

begin;
set search_path = bgm, public;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'bgm_app')    then create role bgm_app    nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'bgm_worker') then create role bgm_worker nologin bypassrls; end if;
end $$;

-- ---------------------------------------------------------------- request context
create or replace function bgm.set_request_context(p_user_id text, p_role text, p_gym_id text, p_member_id text default null, p_trainer_id text default null)
returns void language plpgsql as $$
begin
  if p_role not in ('super_admin','owner','trainer','member','anonymous') then
    raise exception 'invalid role %', p_role using errcode = '22023';
  end if;
  if p_role in ('owner','trainer','member') and p_gym_id is null then
    raise exception 'role % needs a gym', p_role using errcode = '22023';
  end if;
  if p_role = 'member' and p_member_id is null then
    raise exception 'member context needs a member id' using errcode = '22023';
  end if;
  if p_role = 'trainer' and p_trainer_id is null then
    raise exception 'trainer context needs a trainer id' using errcode = '22023';
  end if;
  perform set_config('bgm.user_id',    coalesce(p_user_id, ''),    true);
  perform set_config('bgm.role',       p_role,                     true);
  perform set_config('bgm.gym_id',     coalesce(p_gym_id, ''),     true);
  perform set_config('bgm.member_id',  coalesce(p_member_id, ''),  true);
  perform set_config('bgm.trainer_id', coalesce(p_trainer_id, ''), true);
end $$;

create or replace function bgm.ctx(name text) returns text language sql stable as
  $$ select nullif(current_setting('bgm.' || name, true), '') $$;
create or replace function bgm.ctx_role() returns text language sql stable as $$ select coalesce(bgm.ctx('role'), 'none') $$;
create or replace function bgm.is_super() returns boolean language sql stable as $$ select bgm.ctx_role() = 'super_admin' $$;
create or replace function bgm.in_gym(g text) returns boolean language sql stable as
  $$ select g is not null and g = bgm.ctx('gym_id') $$;
create or replace function bgm.is_owner_of(g text) returns boolean language sql stable as
  $$ select bgm.ctx_role() = 'owner' and bgm.in_gym(g) $$;

-- Public lookup used by sign-up by gym code and by the QR check-in page.
-- Returns only what those screens show, never the whole gym row.
create or replace function bgm.resolve_gym_code(p_code text)
returns table (gym_id text, gym_name text, status text)
language sql stable security definer set search_path = bgm, public as $$
  select id, name, status from bgm.gyms where gym_code = upper(trim(p_code))
$$;

-- ---------------------------------------------------------------- enable RLS everywhere
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'bgm' and tablename not in ('migration_runs') loop
    execute format('alter table bgm.%I enable row level security', t);
    execute format('alter table bgm.%I force row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- policies
-- gyms
create policy gyms_read   on gyms for select using (bgm.is_super() or bgm.in_gym(id));
create policy gyms_update on gyms for update using (bgm.is_super() or bgm.is_owner_of(id)) with check (bgm.is_super() or bgm.is_owner_of(id));
create policy gyms_insert on gyms for insert with check (bgm.is_super() or (bgm.ctx_role() = 'owner' and bgm.in_gym(id)));

-- Tables only the gym's owner (and Super Admin) may see.
do $$ declare t text; begin
  foreach t in array array['gym_subscriptions','gym_api_settings','import_batches','platform_payment_orders','platform_payments','subscription_requests','sms_logs','activity_logs'] loop
    execute format($p$create policy %1$s_owner on bgm.%1$I for all
      using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id))$p$, t);
  end loop;
end $$;

-- Gym settings and plans: everyone in the gym can read; the owner writes.
create policy gym_settings_read  on gym_settings for select using (bgm.is_super() or bgm.in_gym(gym_id));
create policy gym_settings_write on gym_settings for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy plans_read  on plans for select using (bgm.is_super() or bgm.in_gym(gym_id));
create policy plans_write on plans for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));

-- app_users: yourself; an owner sees the logins of their own gym.
create policy users_self  on app_users for select using (bgm.is_super() or id = bgm.ctx('user_id') or bgm.is_owner_of(gym_id));
create policy users_write on app_users for update using (bgm.is_super() or id = bgm.ctx('user_id')) with check (bgm.is_super() or id = bgm.ctx('user_id'));
create policy users_insert on app_users for insert with check (bgm.is_super() or id = bgm.ctx('user_id'));

-- trainers: the owner manages; a trainer sees themself; a member sees only their own trainer.
create policy trainers_owner  on trainers for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy trainers_self   on trainers for select using (bgm.ctx_role() = 'trainer' and id = bgm.ctx('trainer_id'));
create policy trainers_self_u on trainers for update using (bgm.ctx_role() = 'trainer' and id = bgm.ctx('trainer_id')) with check (bgm.ctx_role() = 'trainer' and id = bgm.ctx('trainer_id') and bgm.in_gym(gym_id));
create policy trainers_member on trainers for select using (bgm.ctx_role() = 'member' and exists (select 1 from bgm.members m where m.id = bgm.ctx('member_id') and m.trainer_id = trainers.id));

-- members: owner — the whole gym; trainer — assigned members; member — themself.
create policy members_owner   on members for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy members_trainer on members for select using (bgm.ctx_role() = 'trainer' and bgm.in_gym(gym_id) and trainer_id = bgm.ctx('trainer_id'));
create policy members_trainer_u on members for update using (bgm.ctx_role() = 'trainer' and bgm.in_gym(gym_id) and trainer_id = bgm.ctx('trainer_id')) with check (bgm.in_gym(gym_id));
create policy members_self    on members for select using (bgm.ctx_role() = 'member' and id = bgm.ctx('member_id'));
create policy members_self_u  on members for update using (bgm.ctx_role() = 'member' and id = bgm.ctx('member_id')) with check (id = bgm.ctx('member_id') and bgm.in_gym(gym_id));
-- A member signing up by gym code creates their own Pending record.
create policy members_self_i  on members for insert with check (bgm.ctx_role() = 'member' and id = bgm.ctx('member_id') and bgm.in_gym(gym_id) and status = 'Pending');

create policy plan_rows on member_workout_plan for all
  using (exists (select 1 from bgm.members m where m.id = member_id))       -- visible member ⇒ visible plan (members policies apply)
  with check (exists (select 1 from bgm.members m where m.id = member_id));

-- attendance
create policy att_owner   on attendance_sessions for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy att_trainer on attendance_sessions for select using (bgm.ctx_role() = 'trainer' and bgm.in_gym(gym_id)
  and exists (select 1 from bgm.members m where m.id = member_id and m.trainer_id = bgm.ctx('trainer_id')));
create policy att_self    on attendance_sessions for select using (bgm.ctx_role() = 'member' and member_id = bgm.ctx('member_id'));
create policy att_self_i  on attendance_sessions for insert with check (bgm.ctx_role() = 'member' and member_id = bgm.ctx('member_id') and bgm.in_gym(gym_id));
create policy att_self_u  on attendance_sessions for update using (bgm.ctx_role() = 'member' and member_id = bgm.ctx('member_id')) with check (member_id = bgm.ctx('member_id') and bgm.in_gym(gym_id));

-- Anonymous gym aggregates for members and trainers (head-count and demand),
-- without exposing who is in the gym.
create or replace function bgm.live_counts(p_gym text)
returns table (occupancy bigint, muscle_group text, demand bigint)
language sql stable security definer set search_path = bgm, public as $$
  with live as (
    select distinct on (member_id) member_id, actual_groups
    from bgm.attendance_sessions
    where gym_id = p_gym and check_out_at is null
    order by member_id, check_in_at desc
  )
  select (select count(*) from live), g, count(distinct l.member_id)
  from live l cross join lateral unnest(case when cardinality(l.actual_groups) = 0 then array[null::text] else l.actual_groups end) g
  where bgm.is_super() or bgm.in_gym(p_gym)
  group by g
$$;

-- member → gym payments. A member may only create an unverified claim for themself;
-- only the owner (or a verified Razorpay payment, via bgm_worker) can make it PAID.
create policy mtx_owner  on member_transactions for all using (bgm.is_super() or bgm.is_owner_of(gym_id)) with check (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy mtx_self   on member_transactions for select using (bgm.ctx_role() = 'member' and member_id = bgm.ctx('member_id'));
create policy mtx_self_i on member_transactions for insert with check (bgm.ctx_role() = 'member' and member_id = bgm.ctx('member_id')
  and bgm.in_gym(gym_id) and status in ('CREATED','PENDING_VERIFICATION'));

-- notifications
create policy notif_read on notifications for select using (
  bgm.is_super()
  or ((gym_id is null or bgm.in_gym(gym_id))
      and target_role in (bgm.ctx_role(), 'all')
      and (target_user_id is null or target_user_id = bgm.ctx('user_id'))
      and (target_member_id is null or target_member_id = bgm.ctx('member_id'))));
create policy notif_write on notifications for insert with check (bgm.is_super() or (gym_id is not null and bgm.in_gym(gym_id)));
create policy notif_owner_d on notifications for delete using (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy reads_self on notification_reads for all using (user_id = bgm.ctx('user_id')) with check (user_id = bgm.ctx('user_id'));

-- files
create policy files_rw on files for all
  using (bgm.is_super() or owner_user_id = bgm.ctx('user_id') or bgm.is_owner_of(gym_id))
  with check (bgm.is_super() or owner_user_id = bgm.ctx('user_id') or bgm.is_owner_of(gym_id));

-- platform
create policy ps_read  on platform_settings for select using (true);
create policy ps_write on platform_settings for all using (bgm.is_super()) with check (bgm.is_super());
create policy ann_read on platform_announcements for select using (bgm.is_super() or gym_id is null or bgm.in_gym(gym_id));
create policy ann_write on platform_announcements for insert with check (bgm.is_super());
create policy us_self on user_settings for all using (user_id = bgm.ctx('user_id')) with check (user_id = bgm.ctx('user_id'));
create policy fb_insert on gym_feedback for insert with check (user_id is null or user_id = bgm.ctx('user_id'));
create policy fb_read   on gym_feedback for select using (bgm.is_super() or user_id = bgm.ctx('user_id'));
create policy fb_update on gym_feedback for update using (bgm.is_super()) with check (bgm.is_super());
create policy audit_insert on audit_logs for insert with check (bgm.is_super() or gym_id is null or bgm.in_gym(gym_id));
create policy audit_read   on audit_logs for select using (bgm.is_super() or bgm.is_owner_of(gym_id));
create policy rl_all  on rate_limits for all using (true) with check (true);
create policy idem_all on idempotency_keys for all using (true) with check (true);

-- ---------------------------------------------------------------- grants
grant usage on schema bgm to bgm_app, bgm_worker;
grant select, insert, update, delete on all tables in schema bgm to bgm_worker;
grant usage on all sequences in schema bgm to bgm_worker;

grant select, insert, update, delete on
  gyms, gym_settings, gym_subscriptions, gym_api_settings, plans, trainers, import_batches,
  members, member_workout_plan, attendance_sessions, subscription_requests, notifications,
  notification_reads, files, platform_settings, platform_announcements, user_settings,
  gym_feedback, sms_logs, activity_logs, rate_limits, idempotency_keys, app_users
to bgm_app;
-- History is never deleted or rewritten by the app: payments and the audit log.
grant select, insert, update on member_transactions, platform_payment_orders, platform_payments to bgm_app;
grant select, insert on audit_logs to bgm_app;
revoke all on migration_runs from bgm_app;

-- Run the two public helpers as bgm_worker, which may read across gyms; each
-- returns only aggregate or minimal data and checks the caller's gym itself.
alter function bgm.resolve_gym_code(text) owner to bgm_worker;
alter function bgm.live_counts(text) owner to bgm_worker;

grant execute on function bgm.set_request_context(text, text, text, text, text), bgm.resolve_gym_code(text), bgm.live_counts(text) to bgm_app, bgm_worker;

commit;
