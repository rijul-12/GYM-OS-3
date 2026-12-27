// Runs BGM's daily job (trial and subscription reminders, expiries) by calling
// the app's own endpoint, as Vercel Cron did. EventBridge Scheduler starts it at
// 07:00 IST. Fails loudly (and raises the CloudWatch alarm) unless the app
// answers 200. The job itself is safe to run twice.
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager'

export const deps = {
  secret: async () => (await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: process.env.CRON_SECRET_ARN }))).SecretString,
  fetch: (...a) => fetch(...a),
}

export async function handler() {
  const res = await deps.fetch(process.env.JOB_URL, { headers: { authorization: `Bearer ${await deps.secret()}` }, signal: AbortSignal.timeout(80000) })
  const body = await res.text()
  console.log(JSON.stringify({ status: res.status, body: body.slice(0, 2000) }))
  if (res.status !== 200) throw new Error(`daily job answered ${res.status}`)
  return { status: res.status }
}
