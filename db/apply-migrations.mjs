// Applies db/migrations/*.sql in order and creates the two database logins the
// app uses, with passwords taken from AWS Secrets Manager.
//
//   On AWS (through the RDS Data API, with the admin secret):
//     DB_CLUSTER_ARN=... DB_ADMIN_SECRET_ARN=... DB_APP_SECRET_ARN=... DB_WORKER_SECRET_ARN=... \
//       node db/apply-migrations.mjs
//   Locally (PostgreSQL connection string; logins get the passwords in the env):
//     DATABASE_URL=postgres://... node db/apply-migrations.mjs
//
// Each file runs once, inside one transaction, and is recorded with its SHA-256.
// If an applied file was edited afterwards the run stops: write a new migration
// instead of changing an old one.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(path.join(here, '../migration/aws/package.json'))

// Split SQL into statements, respecting quotes, dollar-quoted bodies and comments.
// The Data API runs one statement per call.
export function splitSql(sql) {
  const out = []; let cur = ''; let i = 0
  while (i < sql.length) {
    const c = sql[i], n = sql[i + 1]
    if (c === '-' && n === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e + 1; cur += '\n'; continue }
    if (c === '/' && n === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; continue }
    if (c === "'") { let j = i + 1; while (j < sql.length) { if (sql[j] === "'" && sql[j + 1] === "'") j += 2; else if (sql[j] === "'") break; else j++ } cur += sql.slice(i, j + 1); i = j + 1; continue }
    if (c === '$') {
      const m = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/)
      if (m) { const tag = m[0]; const e = sql.indexOf(tag, i + tag.length); const end = e < 0 ? sql.length : e + tag.length; cur += sql.slice(i, end); i = end; continue }
    }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.trim()) out.push(cur.trim())
  // Transactions are handled by the runner, so a file's own begin/commit are dropped.
  return out.filter(s => !/^(begin|commit)$/i.test(s))
}

function pgRunner() {
  const { Client } = require('pg')
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  return {
    async open() { await c.connect() },
    async begin() { await c.query('begin') }, async commit() { await c.query('commit') }, async rollback() { await c.query('rollback') },
    async exec(sql, params = []) { return (await c.query(sql, params)).rows },
    async close() { await c.end() },
  }
}

function dataApiRunner() {
  const { RDSDataClient, ExecuteStatementCommand, BeginTransactionCommand, CommitTransactionCommand, RollbackTransactionCommand } = require('@aws-sdk/client-rds-data')
  const rds = new RDSDataClient({ region: process.env.AWS_REGION || 'ap-south-1' })
  const base = { resourceArn: process.env.DB_CLUSTER_ARN, secretArn: process.env.DB_ADMIN_SECRET_ARN, database: process.env.DB_NAME || 'bgm' }
  let tx = null
  return {
    async open() {},
    async begin() { tx = (await rds.send(new BeginTransactionCommand(base))).transactionId },
    async commit() { await rds.send(new CommitTransactionCommand({ ...base, transactionId: tx })); tx = null },
    async rollback() { if (tx) await rds.send(new RollbackTransactionCommand({ ...base, transactionId: tx })); tx = null },
    async exec(sql, params = []) {
      const r = await rds.send(new ExecuteStatementCommand({ ...base, transactionId: tx || undefined, sql: params.reduce((s, _, i) => s.replace(`$${i + 1}`, `:p${i + 1}`), sql), parameters: params.map((v, i) => ({ name: `p${i + 1}`, value: { stringValue: String(v) } })), formatRecordsAs: 'JSON' }))
      return JSON.parse(r.formattedRecords || '[]')
    },
    async close() {},
  }
}

async function secretPassword(arn, envName) {
  if (!arn) return process.env[envName] || null
  const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager')
  const s = await new SecretsManagerClient({ region: process.env.AWS_REGION || 'ap-south-1' }).send(new GetSecretValueCommand({ SecretId: arn }))
  return JSON.parse(s.SecretString).password
}

export async function applyMigrations({ runner, dir = path.join(here, 'migrations'), log = console.log } = {}) {
  runner ||= process.env.DATABASE_URL ? pgRunner() : dataApiRunner()
  await runner.open()
  try {
    await runner.exec(`create table if not exists public.bgm_schema_migrations (file text primary key, sha256 text not null, applied_at timestamptz not null default now())`)
    const applied = new Map((await runner.exec('select file, sha256 from public.bgm_schema_migrations')).map(r => [r.file, r.sha256]))
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    for (const f of files) {
      const sql = fs.readFileSync(path.join(dir, f), 'utf8')
      const sha = crypto.createHash('sha256').update(sql).digest('hex')
      if (applied.has(f)) { if (applied.get(f) !== sha) throw new Error(`${f} changed after it was applied; add a new migration instead`); continue }
      await runner.begin()
      try {
        for (const stmt of splitSql(sql)) await runner.exec(stmt)
        await runner.exec('insert into public.bgm_schema_migrations (file, sha256) values ($1, $2)', [f, sha])
        await runner.commit(); log(`applied ${f}`)
      } catch (e) { await runner.rollback(); throw new Error(`${f}: ${e.message}`) }
    }
    // Logins for the Data API: members of the roles defined in 0002.
    for (const [login, role, arn, env] of [['bgm_app_login', 'bgm_app', process.env.DB_APP_SECRET_ARN, 'BGM_APP_DB_PASSWORD'], ['bgm_worker_login', 'bgm_worker', process.env.DB_WORKER_SECRET_ARN, 'BGM_WORKER_DB_PASSWORD']]) {
      const pw = await secretPassword(arn, env)
      if (!pw) { log(`skipped ${login}: no password given`); continue }
      const exists = (await runner.exec('select 1 from pg_roles where rolname = $1', [login])).length > 0
      await runner.exec(`do $do$ begin execute format('${exists ? 'alter' : 'create'} role %I login password %L', '${login}', '${pw.replace(/'/g, "''")}'); end $do$`)
      await runner.exec(`grant ${role} to ${login}`)
      await runner.exec(`alter role ${login} set search_path = bgm, public`)
      log(`${exists ? 'updated' : 'created'} ${login}`)
    }
  } finally { await runner.close() }
}

if (import.meta.url === `file://${process.argv[1]}`) applyMigrations().catch(e => { console.error(e.message); process.exit(1) })
