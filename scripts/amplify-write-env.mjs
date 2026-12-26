#!/usr/bin/env node
// Build step for AWS Amplify Hosting (classic, amplify.yml).
//
// Amplify Hosting gives console environment variables to the BUILD only; a
// Next.js server running on Amplify compute does not see them at runtime. The
// documented fix is to write the variables the server needs into
// .env.production before `next build`. This script does that, safely:
//
//   * only the variables BGM actually reads (an allowlist, never `env` wholesale),
//   * values are encoded so that Next.js's own loader (@next/env) reads back
//     exactly what was set, which the script then checks (newlines in the
//     Firebase private key, `$` signs in passwords...),
//   * the build fails, naming the variable, if a required one is missing, if a
//     value would not survive the round trip, or if a secret-looking variable is
//     given a NEXT_PUBLIC_ name (those are copied into every visitor's browser).
//
// It never prints a value. Run it from the repository root.

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const REQUIRED = [
    'NEXT_PUBLIC_FIREBASE_API_KEY',
    'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
    'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
    'NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET',
    'NEXT_PUBLIC_FIREBASE_APP_ID',
    'FIREBASE_PROJECT_ID',
    'FIREBASE_CLIENT_EMAIL',
    'FIREBASE_PRIVATE_KEY',
]

const OPTIONAL = [
    'NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
    'NEXT_PUBLIC_RAZORPAY_KEY_ID',
    'NEXT_PUBLIC_APP_URL',
    'APP_URL',
    'RESEND_API_KEY',
    'EMAIL_FROM',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'SUPPORT_EMAIL',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'TWILIO_MESSAGING_SERVICE_SID',
    'TWILIO_PHONE_NUMBER',
    'CRON_SECRET',
    'FIREBASE_WEBHOOK_SECRET',
]

const SECRET_WORDS = /(SECRET|PRIVATE|PASSWORD|PASS|TOKEN|AUTH_TOKEN|CLIENT_EMAIL)/

const target = path.resolve(process.argv[2] || '.env.production')
const problems = []

// Secrets must never be NEXT_PUBLIC_: Next.js inlines those into browser code.
for (const name of Object.keys(process.env)) {
    if (name.startsWith('NEXT_PUBLIC_') && SECRET_WORDS.test(name.slice('NEXT_PUBLIC_'.length))) {
        problems.push(`${name} looks like a secret but has a NEXT_PUBLIC_ name, which would publish it to every visitor. Rename it without NEXT_PUBLIC_.`)
    }
}

const missing = REQUIRED.filter(k => !process.env[k] || !process.env[k].trim())
if (missing.length) problems.push(`Missing required environment variables: ${missing.join(', ')}`)

/**
 * Ways of writing a value that dotenv (used by @next/env) may read back
 * unchanged, best first. dotenv-expand treats $NAME as a reference, so `$` is
 * escaped with a backslash. Which form works depends on the quotes, `#`, and
 * newlines in the value, so the script tries them in order and checks.
 */
function encodings(value) {
    const v = value.replace(/\$/g, '\\$')
    const forms = []
    if (/[\r\n]/.test(value)) {
        forms.push(`"${v.replace(/\r\n|\r|\n/g, '\\n')}"`) // dotenv turns \n back into a newline
        forms.push(`\`${v}\``)
    } else {
        forms.push(`'${v}'`, `"${v}"`, `\`${v}\``)
    }
    return forms
}

const names = [...REQUIRED, ...OPTIONAL].filter(k => process.env[k] !== undefined && process.env[k] !== '')
const choice = Object.fromEntries(names.map(k => [k, 0]))

/** Loads the file with the loader Next.js uses, in a clean environment. Values pass only between the two processes. */
function readBack() {
    const probe = `
        const { loadEnvConfig } = require('@next/env');
        const { combinedEnv } = loadEnvConfig(process.argv[1], false, { info() {}, error() {} }, true);
        process.stdout.write(JSON.stringify(combinedEnv));
    `
    const res = spawnSync(process.execPath, ['-e', probe, path.dirname(target)], {
        env: { PATH: process.env.PATH, NODE_ENV: 'production' },
        cwd: process.cwd(),
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
    })
    if (res.status !== 0) return null
    return JSON.parse(res.stdout)
}

if (!problems.length) {
    for (let round = 0; ; round++) {
        const lines = names.map(k => `${k}=${encodings(process.env[k])[choice[k]]}`)
        fs.writeFileSync(target, lines.join('\n') + '\n', { mode: 0o600 })
        const loaded = readBack()
        if (!loaded) { problems.push(`Could not read ${path.basename(target)} back with @next/env.`); break }
        const wrong = names.filter(k => loaded[k] !== process.env[k])
        if (!wrong.length) break
        const exhausted = wrong.filter(k => choice[k] + 1 >= encodings(process.env[k]).length)
        if (exhausted.length) {
            for (const k of exhausted) problems.push(`${k} cannot be passed to the server unchanged (Next.js reads a different value). Avoid mixing quotes, # and $ in it, or change the value.`)
            break
        }
        for (const k of wrong) choice[k]++
    }
}

if (problems.length) {
    try { fs.rmSync(target, { force: true }) } catch {}
    console.error('BGM: environment check failed, the build is stopped so a broken site is not deployed:')
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
}

const skipped = OPTIONAL.filter(k => !names.includes(k))
console.log(`BGM: wrote ${names.length} variables to ${path.basename(target)} for the server runtime (values not shown).`)
if (skipped.length) console.log(`BGM: not set (the matching feature reports itself as not configured): ${skipped.join(', ')}`)
