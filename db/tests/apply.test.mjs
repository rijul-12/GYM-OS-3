// The migration runner: statement splitting (used for the Data API) and a full
// apply through it, then a second apply that must change nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { splitSql, applyMigrations } from '../apply-migrations.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const { Client } = createRequire(path.join(here, '../../migration/aws/package.json'))('pg')
const ADMIN_URL = process.env.DATABASE_URL || 'postgres://postgres@localhost:5432/postgres'

test('splitting keeps semicolons inside quotes, dollar-quoted bodies and comments', () => {
  const s = splitSql(`begin; select 'a;b'; -- c;d\ncreate function f() returns int language sql as $$ select 1; $$; do $x$ begin perform 1; end $x$; /* e; */ select 2; commit;`)
  assert.deepEqual(s, [`select 'a;b'`, `create function f() returns int language sql as $$ select 1; $$`, `do $x$ begin perform 1; end $x$`, `select 2`])
})

test('migrations apply one statement at a time, create the logins, and a second run changes nothing', async () => {
  const db = `bgm_apply_test_${process.pid}`
  const admin = new Client({ connectionString: ADMIN_URL }); admin.on('error', () => {}); await admin.connect()
  await admin.query(`create database ${db}`)
  const u = new URL(ADMIN_URL); u.pathname = '/' + db
  const c = new Client({ connectionString: u.toString() }); c.on('error', () => {}); await c.connect()
  // A runner that sends each statement separately, as the Data API does.
  const runner = { open: async () => {}, close: async () => {}, begin: () => c.query('begin'), commit: () => c.query('commit'), rollback: () => c.query('rollback'),
    exec: async (sql, p = []) => { assert.ok(!/;\s*\S/.test(sql.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, '').replace(/'(?:[^']|'')*'/g, '')), 'one statement per call'); return (await c.query(sql, p)).rows } }
  try {
    process.env.BGM_APP_DB_PASSWORD = 'app-pw'; process.env.BGM_WORKER_DB_PASSWORD = 'worker-pw'
    const logs = []
    await applyMigrations({ runner, log: m => logs.push(m) })
    assert.deepEqual(logs.filter(l => l.startsWith('applied')), ['applied 0001_schema.sql', 'applied 0002_security.sql', 'applied 0003_indexes.sql', 'applied 0004_change_log.sql'])
    const tables = Number((await c.query(`select count(*) from pg_tables where schemaname = 'bgm'`)).rows[0].count)
    assert.equal(tables, 29)
    const roles = (await c.query(`select r.rolname, m.rolname member_of from pg_auth_members a join pg_roles r on r.oid = a.member join pg_roles m on m.oid = a.roleid where r.rolname like 'bgm_%_login' order by 1`)).rows
    assert.deepEqual(roles, [{ rolname: 'bgm_app_login', member_of: 'bgm_app' }, { rolname: 'bgm_worker_login', member_of: 'bgm_worker' }])
    const again = []
    await applyMigrations({ runner, log: m => again.push(m) })
    assert.deepEqual(again.filter(l => l.startsWith('applied')), [])
  } finally {
    await c.end(); await admin.query(`drop database ${db} with (force)`)
    for (const r of ['bgm_app_login', 'bgm_worker_login']) await admin.query(`drop role if exists ${r}`)
    await admin.end()
  }
})
