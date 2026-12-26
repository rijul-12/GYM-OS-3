// BGM on AWS — monthly cost model. Prices: AWS public price list for
// ap-south-1 (Mumbai), downloaded 26 Dec 2026, and the new Amplify plan page.
// Every assumption is a named constant: change one and rerun.
//   node migration/aws/cost-model.mjs
const P = {   // USD
  auroraAcuHour: 0.18, auroraStorageGbMonth: 0.11, auroraIoPerMillion: 0.22,
  dataApiPerMillion: 0.397, cognitoLiteMau: 0.0055, cognitoFreeMau: 10000,
  appsyncOpsPerMillion: 1.0, appsyncConnMinPerMillion: 0.08, sesPerEmail: 0.0001,
  kmsKey: 1.0, secret: 0.40, logsIngestGb: 0.67, logsStoreGbMonth: 0.03,
  s3GbMonth: 0.025,
  amplify: { Pro: { usd: 20, cdn: 1e6, stopAt: 3e6, vcpuH: 100 }, 'Pro Plus': { usd: 45, cdn: 10e6, stopAt: 30e6, vcpuH: 150 } },
}
const A = {   // assumptions per gym per month unless stated
  members: 150, mauPerGym: 103,              // 100 members sign in in a month + 3 staff
  checkinsPerDay: 60,
  cdnRequestsPerDay: 1700,                   // check-in flows ~1,200 + owner/staff 300 + members 200 (no polling)
  pollingRequestsPerDay: 3400,               // one Live Traffic screen open 14 h at 15 s, if polling stays
  serverShare: 0.7, vcpuSecondsPerServerReq: 0.03, buildVcpuHours: 2,   // builds per month for the whole app
  sqlPerServerReq: 6, ioPerGymMonth: 100e3, storageGbPerGym: 0.035,
  screenMinutes: 14 * 60 * 30, eventOpsPerCheckin: 6,
  emailsPerGym: 60, logGbPerGym: 0.015, photoGbPerGym: 0.015,
  acu: { 10: 0.5, 50: 0.6, 100: 0.8, 500: 1.5 }, standbyFrom: 100,
}
const round = x => Math.round(x * 100) / 100
function month(gyms, { polling = false } = {}) {
  const cdn = gyms * 30 * (A.cdnRequestsPerDay + (polling ? A.pollingRequestsPerDay : 0))
  const serverReq = cdn * A.serverShare
  const vcpuH = serverReq * A.vcpuSecondsPerServerReq / 3600 + A.buildVcpuHours
  const plan = cdn <= P.amplify.Pro.cdn && vcpuH <= P.amplify.Pro.vcpuH ? 'Pro' : 'Pro Plus'
  const pl = P.amplify[plan]
  const acu = A.acu[gyms] ?? 0.5
  const instances = gyms >= A.standbyFrom ? 2 : 1
  const fixed = {
    'Amplify plan': pl.usd,
    [`Aurora compute (${acu} ACU avg × ${instances})`]: acu * 730 * P.auroraAcuHour * instances,
    'KMS key': P.kmsKey, 'Secrets Manager (5)': 5 * P.secret,
  }
  const usage = {
    'Aurora storage + I/O': gyms * A.storageGbPerGym * P.auroraStorageGbMonth + gyms * A.ioPerGymMonth / 1e6 * P.auroraIoPerMillion,
    'RDS Data API': serverReq * A.sqlPerServerReq / 1e6 * P.dataApiPerMillion,
    'Cognito (Lite)': Math.max(0, gyms * A.mauPerGym - P.cognitoFreeMau) * P.cognitoLiteMau,
    'AppSync Events': gyms * (A.screenMinutes / 1e6 * P.appsyncConnMinPerMillion + A.checkinsPerDay * 30 * A.eventOpsPerCheckin / 1e6 * P.appsyncOpsPerMillion),
    'SES e-mail': gyms * A.emailsPerGym * P.sesPerEmail,
    'CloudWatch logs': gyms * A.logGbPerGym * (P.logsIngestGb + P.logsStoreGbMonth),
    'S3 storage': gyms * A.photoGbPerGym * P.s3GbMonth,
  }
  const total = Object.values(fixed).reduce((a, b) => a + b, 0) + Object.values(usage).reduce((a, b) => a + b, 0)
  const warnings = []
  if (cdn > pl.cdn) warnings.push(`${(cdn / 1e6).toFixed(1)} M CDN requests > ${pl.cdn / 1e6} M included${cdn > pl.stopAt ? ' — SITE STOPS without overage' : ' (overage billed)'}`)
  if (vcpuH > pl.vcpuH) warnings.push(`${vcpuH.toFixed(0)} vCPU-hours > ${pl.vcpuH} included (overage billed or compute pauses)`)
  return { gyms, plan, cdn, vcpuH: round(vcpuH), fixed, usage, total: round(total), warnings }
}
const rows = [10, 50, 100, 500].map(g => month(g))
const polling = [10, 50, 100, 500].map(g => month(g, { polling: true }))
console.log('| | ' + rows.map(r => `${r.gyms} gyms`).join(' | ') + ' |')
console.log('|---|' + rows.map(() => '---:').join('|') + '|')
const keys = [...new Set(rows.flatMap(r => [...Object.keys(r.fixed).map(k => k.replace(/\(.*\)/, '').trim()), ...Object.keys(r.usage)]))]
const val = (r, k) => { const f = Object.entries(r.fixed).find(([n]) => n.startsWith(k)); return f ? f[1] : r.usage[k] }
for (const k of keys) console.log(`| ${k} | ` + rows.map(r => `$${round(val(r, k) ?? 0).toFixed(2)}`).join(' | ') + ' |')
console.log('| **Total / month** | ' + rows.map(r => `**$${r.total.toFixed(0)}**`).join(' | ') + ' |')
console.log('| Amplify plan | ' + rows.map(r => r.plan).join(' | ') + ' |')
console.log('| CDN requests / month | ' + rows.map(r => `${(r.cdn / 1e6).toFixed(2)} M`).join(' | ') + ' |')
console.log('| Amplify vCPU-hours | ' + rows.map(r => r.vcpuH).join(' | ') + ' |')
console.log('| Aurora instances | ' + rows.map(r => r.gyms >= A.standbyFrom ? '2 (standby)' : '1').join(' | ') + ' |')
console.log('\nWarnings:'); for (const r of rows) for (const w of r.warnings) console.log(`- ${r.gyms} gyms: ${w}`)
console.log('\nIf screens keep polling instead of using live updates:'); for (const r of polling) console.log(`- ${r.gyms} gyms: ${(r.cdn / 1e6).toFixed(1)} M requests/month, plan ${r.plan}, total $${r.total.toFixed(0)}${r.warnings.length ? ' — ' + r.warnings.join('; ') : ''}`)
