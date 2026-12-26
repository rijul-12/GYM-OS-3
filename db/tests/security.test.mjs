// Tenant-isolation and integrity tests for the Aurora PostgreSQL schema.
// Runs against any PostgreSQL 16+ (DATABASE_URL, default a local server).
// Creates a scratch database, applies db/migrations, seeds two gyms, then acts
// as each role through bgm_app, the role the web app uses, where row-level
// security applies.
//
//   cd migration/aws && npm install && DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(path.join(here, '../../migration/aws/package.json'))
const { Client } = require('pg')

const ADMIN_URL = process.env.DATABASE_URL || 'postgres://postgres@localhost:5432/postgres'
const DB = `bgm_sec_test_${process.pid}`
let admin, db

const migrations = fs.readdirSync(path.join(here, '../migrations')).filter(f => f.endsWith('.sql')).sort()

before(async () => {
  admin = new Client({ connectionString: ADMIN_URL }); admin.on('error', () => {}); await admin.connect()
  await admin.query(`create database ${DB}`)
  const u = new URL(ADMIN_URL); u.pathname = '/' + DB
  db = new Client({ connectionString: u.toString() }); db.on('error', () => {}); await db.connect()
  for (const m of migrations) await db.query(fs.readFileSync(path.join(here, '../migrations', m), 'utf8'))
  await db.query(`set search_path = bgm, public`)
  // Seed as the migration owner (RLS does not apply to a superuser).
  await db.query(`
    insert into app_users (id, email, role) values
      ('u-admin','admin@example.com','super_admin'), ('u-ownA','a@example.com','owner'), ('u-ownB','b@example.com','owner'),
      ('u-trA1','t1@example.com','trainer'), ('u-trA2','t2@example.com','trainer'), ('u-mA1','m1@example.com','member'), ('u-mA2','m2@example.com','member');
    insert into gyms (id, name, owner_user_id, status, gym_code) values
      ('GYM-A','Gym A','u-ownA','Active','GYM-A'), ('GYM-B','Gym B','u-ownB','Active','GYM-B');
    update app_users set gym_id = 'GYM-A' where id in ('u-ownA','u-trA1','u-trA2','u-mA1','u-mA2');
    update app_users set gym_id = 'GYM-B' where id = 'u-ownB';
    insert into gym_settings (gym_id, upi_enabled, upi_id) values ('GYM-A', true, 'gyma@upi'), ('GYM-B', true, 'gymb@upi');
    insert into trainers (id, gym_id, user_id, status, name, salary) values
      ('TA1','GYM-A','u-trA1','Active','Trainer One', 20000), ('TA2','GYM-A','u-trA2','Active','Trainer Two', 21000);
    insert into members (id, gym_id, user_id, name, status, trainer_id, outstanding) values
      ('MA1','GYM-A','u-mA1','Member A1','Active','TA1', 500), ('MA2','GYM-A','u-mA2','Member A2','Active',null, 0),
      ('MB1','GYM-B',null,'Member B1','Active',null, 900);
    insert into member_transactions (id, gym_id, member_id, amount, status) values
      ('TX-A1','GYM-A','MA1',1000,'PAID'), ('TX-A2','GYM-A','MA2',800,'PAID'), ('TX-B1','GYM-B','MB1',1200,'PAID');
    insert into notifications (id, gym_id, target_role, target_member_id, title) values
      ('N-A1','GYM-A','member','MA1','For A1'), ('N-A2','GYM-A','member','MA2','For A2'), ('N-B1','GYM-B','member','MB1','For B1');
    insert into audit_logs (id, gym_id, action) values ('AU-1','GYM-A','seed');
  `)
})

after(async () => {
  await db?.end()
  await admin?.query(`drop database if exists ${DB} with (force)`)
  await admin?.end()
})

// Run fn inside a transaction as bgm_app with the given request context; always rolled back.
async function as(ctx, fn) {
  await db.query('begin')
  try {
    await db.query('set local role bgm_app')
    if (ctx) await db.query('select bgm.set_request_context($1,$2,$3,$4,$5)', [ctx.user, ctx.role, ctx.gym ?? null, ctx.member ?? null, ctx.trainer ?? null])
    return await fn((sql, params) => db.query(sql, params))
  } finally { await db.query('rollback') }
}
const ownerA  = { user: 'u-ownA', role: 'owner', gym: 'GYM-A' }
const trainer = { user: 'u-trA1', role: 'trainer', gym: 'GYM-A', trainer: 'TA1' }
const memberA = { user: 'u-mA1', role: 'member', gym: 'GYM-A', member: 'MA1' }
const superA  = { user: 'u-admin', role: 'super_admin' }
const ids = r => r.rows.map(x => x.id).sort()

test('an owner sees only their own gym, even when asking for another gym by id', async () => {
  await as(ownerA, async q => {
    assert.deepEqual(ids(await q('select id from bgm.members')), ['MA1', 'MA2'])
    assert.equal((await q(`select id from bgm.members where id = 'MB1'`)).rowCount, 0)
    assert.equal((await q(`select id from bgm.member_transactions where gym_id = 'GYM-B'`)).rowCount, 0)
    assert.deepEqual(ids(await q('select id from bgm.gyms')), ['GYM-A'])
    assert.equal((await q(`select upi_id from bgm.gym_settings where gym_id = 'GYM-B'`)).rowCount, 0)
  })
})

test('an owner cannot change or add rows in another gym', async () => {
  await as(ownerA, async q => {
    assert.equal((await q(`update bgm.members set name = 'x' where id = 'MB1'`)).rowCount, 0)
    assert.equal((await q(`update bgm.gyms set status = 'Suspended' where id = 'GYM-B'`)).rowCount, 0)
  })
  await assert.rejects(as(ownerA, q => q(`insert into bgm.members (id, gym_id, name, status) values ('X','GYM-B','x','Active')`)), /row-level security/)
  await assert.rejects(as(ownerA, q => q(`update bgm.members set gym_id = 'GYM-B' where id = 'MA1'`)), /row-level security/)
})

test('a trainer sees only assigned members, and no payments', async () => {
  await as(trainer, async q => {
    assert.deepEqual(ids(await q('select id from bgm.members')), ['MA1'])
    assert.equal((await q('select id from bgm.member_transactions')).rowCount, 0)
    assert.deepEqual(ids(await q('select id from bgm.trainers')), ['TA1'])
    assert.equal((await q(`update bgm.members set goal = 'x' where id = 'MA2'`)).rowCount, 0)
  })
})

test('a member sees only themself, their own payments and their own notifications', async () => {
  await as(memberA, async q => {
    assert.deepEqual(ids(await q('select id from bgm.members')), ['MA1'])
    assert.deepEqual(ids(await q('select id from bgm.member_transactions')), ['TX-A1'])
    assert.deepEqual(ids(await q('select id from bgm.notifications')), ['N-A1'])
    assert.deepEqual(ids(await q('select id from bgm.trainers')), ['TA1'])
  })
})

test('a member can submit an unverified UPI claim but can never mark a payment PAID', async () => {
  await as(memberA, async q => {
    await q(`insert into bgm.member_transactions (id, gym_id, member_id, amount, status, method) values ('TX-NEW','GYM-A','MA1',500,'PENDING_VERIFICATION','upi')`)
    assert.equal((await q(`update bgm.member_transactions set status = 'PAID' where id = 'TX-NEW'`)).rowCount, 0)
  })
  await assert.rejects(as(memberA, q => q(`insert into bgm.member_transactions (id, gym_id, member_id, amount, status) values ('TX-BAD','GYM-A','MA1',500,'PAID')`)), /row-level security/)
  await assert.rejects(as(memberA, q => q(`insert into bgm.member_transactions (id, gym_id, member_id, amount, status) values ('TX-BAD','GYM-A','MA2',500,'PENDING_VERIFICATION')`)), /row-level security/)
})

test('payment history and the audit log cannot be deleted by the app', async () => {
  await assert.rejects(as(ownerA, q => q(`delete from bgm.member_transactions where id = 'TX-A1'`)), /permission denied/)
  await assert.rejects(as(ownerA, q => q(`delete from bgm.audit_logs`)), /permission denied/)
  await assert.rejects(as(superA, q => q(`update bgm.audit_logs set action = 'x'`)), /permission denied/)
})

test('without a request context the app sees nothing', async () => {
  await as(null, async q => {
    assert.equal((await q('select id from bgm.members')).rowCount, 0)
    assert.equal((await q('select id from bgm.gyms')).rowCount, 0)
  })
})

test('a context that does not make sense is refused', async () => {
  await assert.rejects(as({ user: 'u-ownA', role: 'owner' }, async () => {}), /needs a gym/)
  await assert.rejects(as({ user: 'u-mA1', role: 'member', gym: 'GYM-A' }, async () => {}), /member id/)
  await assert.rejects(as({ user: 'x', role: 'root', gym: 'GYM-A' }, async () => {}), /invalid role/)
})

test('Super Admin sees every gym', async () => {
  await as(superA, async q => assert.deepEqual(ids(await q('select id from bgm.gyms')), ['GYM-A', 'GYM-B']))
})

test('a member cannot have two live sessions; after checking out they can check in again', async () => {
  await as(memberA, async q => {
    await q(`insert into bgm.attendance_sessions (id, gym_id, member_id, check_in_at, status, actual_groups) values ('S1','GYM-A','MA1', now(), 'Active', '{Chest}')`)
    await q('savepoint s')
    await assert.rejects(q(`insert into bgm.attendance_sessions (id, gym_id, member_id, check_in_at, status) values ('S2','GYM-A','MA1', now(), 'Active')`), /attendance_one_live_session/)
    await q('rollback to savepoint s')
    await q(`update bgm.attendance_sessions set check_out_at = now() + interval '1 hour', status = 'Completed' where id = 'S1'`)
    await q(`insert into bgm.attendance_sessions (id, gym_id, member_id, check_in_at, status) values ('S3','GYM-A','MA1', now() + interval '2 hours', 'Active')`)
  })
})

test('occupancy counts people once; demand counts each chosen muscle group; finished sessions count for neither', async () => {
  await db.query('begin')
  try {
    // 10 members choose Chest + Shoulders; 1 more finished their session already.
    for (let i = 0; i < 11; i++) {
      await db.query(`insert into bgm.members (id, gym_id, name, status) values ($1,'GYM-A',$1,'Active')`, [`D${i}`])
      await db.query(`insert into bgm.attendance_sessions (id, gym_id, member_id, check_in_at, check_out_at, status, actual_groups)
        values ($1,'GYM-A',$2, now() - interval '30 minutes', $3, $4, '{Chest,Shoulders}')`, [`DS${i}`, `D${i}`, i === 10 ? new Date() : null, i === 10 ? 'Completed' : 'Active'])
    }
    await db.query('set local role bgm_app')
    await db.query('select bgm.set_request_context($1,$2,$3,$4,$5)', ['u-mA1', 'member', 'GYM-A', 'MA1', null])
    const r = await db.query(`select * from bgm.live_counts('GYM-A') order by muscle_group`)
    assert.deepEqual(r.rows.map(x => [Number(x.occupancy), x.muscle_group, Number(x.demand)]), [[10, 'Chest', 10], [10, 'Shoulders', 10]])
    // Another gym's counts are not available to this member.
    assert.equal((await db.query(`select * from bgm.live_counts('GYM-B')`)).rowCount, 0)
  } finally { await db.query('rollback') }
})

test('a gym code resolves to the gym; after regeneration the old code stops working', async () => {
  await as({ user: null, role: 'anonymous' }, async q => {
    const r = await q(`select * from bgm.resolve_gym_code('gym-a')`)
    assert.deepEqual(r.rows, [{ gym_id: 'GYM-A', gym_name: 'Gym A', status: 'Active' }])
    assert.equal((await q('select id from bgm.gyms')).rowCount, 0)
  })
  await db.query('begin')
  try {
    await db.query(`update bgm.gyms set gym_code = 'GYM-A-NEW' where id = 'GYM-A'`)
    await db.query('set local role bgm_app')
    assert.equal((await db.query(`select * from bgm.resolve_gym_code('GYM-A')`)).rowCount, 0)
    assert.equal((await db.query(`select * from bgm.resolve_gym_code('GYM-A-NEW')`)).rowCount, 1)
  } finally { await db.query('rollback') }
})

test('removing a trainer unassigns members and never deletes them', async () => {
  await db.query('begin')
  try {
    await db.query(`delete from bgm.trainers where id = 'TA1'`)
    const r = await db.query(`select id, trainer_id from bgm.members where id = 'MA1'`)
    assert.deepEqual(r.rows, [{ id: 'MA1', trainer_id: null }])
  } finally { await db.query('rollback') }
})

test('deleting a member keeps their payment history', async () => {
  await db.query('begin')
  try {
    await db.query(`delete from bgm.members where id = 'MA2'`)
    const r = await db.query(`select id, member_id from bgm.member_transactions where id = 'TX-A2'`)
    assert.deepEqual(r.rows, [{ id: 'TX-A2', member_id: null }])
  } finally { await db.query('rollback') }
})

test('every write the app makes is in the change log, which the app cannot read', async () => {
  await db.query('begin')
  try {
    const start = (await db.query(`select coalesce(max(id), 0) m from bgm.change_log`)).rows[0].m
    await db.query('set local role bgm_app')
    await db.query('select bgm.set_request_context($1,$2,$3,$4,$5)', ['u-ownA', 'owner', 'GYM-A', null, null])
    await db.query(`insert into bgm.attendance_sessions (id, gym_id, member_id, check_in_at, status) values ('S-LOG', 'GYM-A', 'MA2', now(), 'Active')`)
    await db.query(`update bgm.attendance_sessions set check_out_at = now() where id = 'S-LOG'`)
    await db.query(`update bgm.members set phone = '9999999999' where id = 'MA2'`)
    await db.query('savepoint peek')
    await assert.rejects(db.query('select * from bgm.change_log'), /permission denied/)
    await db.query('rollback to savepoint peek')
    await db.query('reset role')
    const r = await db.query(`select table_name, op, row_data->>'id' id from bgm.change_log where id > $1 order by id`, [start])
    const seen = r.rows.map(x => `${x.table_name}:${x.op}:${x.id}`)
    // Also includes the member row the check-in trigger updates (last_check_in_at).
    for (const want of ['attendance_sessions:INSERT:S-LOG', 'attendance_sessions:UPDATE:S-LOG', 'members:UPDATE:MA2']) assert.ok(seen.includes(want), `${want} in ${seen}`)
    assert.ok(seen.indexOf('attendance_sessions:INSERT:S-LOG') < seen.indexOf('attendance_sessions:UPDATE:S-LOG'))
    // A member deletion is logged with the deleted row, and its payments' cleared link too.
    await db.query(`delete from bgm.members where id = 'MA2'`)
    const d = await db.query(`select table_name, op, row_data->>'id' id from bgm.change_log where id > $1 and op <> 'INSERT' and table_name <> 'attendance_sessions' order by id`, [start])
    assert.ok(d.rows.some(x => x.table_name === 'members' && x.op === 'DELETE' && x.id === 'MA2'))
    assert.ok(d.rows.some(x => x.table_name === 'member_transactions' && x.op === 'UPDATE' && x.id === 'TX-A2'))
  } finally { await db.query('rollback') }
})
