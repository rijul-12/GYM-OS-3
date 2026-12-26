-- Change log: every insert, update and delete in the bgm schema, with the row.
-- Used to copy AWS writes back to Firebase if a cutover is rolled back
-- (BGM_AWS_ROLLBACK_PLAN.md), and to see exactly what changed after cutover.
-- Written by a trigger owned by bgm_worker, so it works under RLS; the web
-- app role can neither read nor change it.
begin;
set search_path = bgm, public;

create table change_log (
  id          bigserial primary key,
  at          timestamptz not null default clock_timestamp(),
  table_name  text not null,
  op          text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  row_data    jsonb not null
);
create index change_log_at on change_log (at);
alter table change_log enable row level security;
alter table change_log force row level security;
create policy change_log_worker on change_log to bgm_worker using (true) with check (true);
grant select, insert on change_log to bgm_worker;
grant usage on sequence change_log_id_seq to bgm_worker;

create function record_change() returns trigger
language plpgsql security definer set search_path = bgm, public as $$
begin
  insert into bgm.change_log (table_name, op, row_data)
  values (tg_table_name, tg_op, to_jsonb(case when tg_op = 'DELETE' then old else new end));
  return null;
end $$;
alter function record_change() owner to bgm_worker;
revoke all on function record_change() from public;

do $do$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'bgm'
           and tablename not in ('change_log', 'rate_limits', 'migration_runs', 'idempotency_keys')
  loop
    execute format('create trigger %I after insert or update or delete on bgm.%I for each row execute function bgm.record_change()', t || '_change_log', t);
  end loop;
end $do$;
commit;
