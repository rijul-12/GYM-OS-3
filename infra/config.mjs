// Per-stage settings. No secrets here. Use a separate AWS account for each
// stage if you can (set `account`); the stacks also work in one account.
export const stages = {
  staging: {
    account: undefined,
    amplifyAppId: '*',                 // after creating the Amplify app, put its id here and redeploy to narrow the role's trust
    appUrl: 'https://staging.gymos.app',
    appOrigins: ['https://staging.gymos.app', 'https://*.amplify.app', 'http://localhost:3000'],
    domain: undefined,                 // SES domain identity lives in production
    sesFromAddress: undefined,         // Cognito sends with its own limited sender in staging
    dbMinAcu: 0,                       // pauses when idle (~15 s to wake): fine for staging
    dbMaxAcu: 2,
    dbStandby: false,
    enableDailyJob: false,
    monthlyBudgetUsd: 40,
    alertEmail: undefined,
  },
  production: {
    account: undefined,
    amplifyAppId: '*',                 // after creating the Amplify app, put its id here and redeploy to narrow the role's trust
    appUrl: 'https://gymos.app',
    appOrigins: ['https://gymos.app', 'https://www.gymos.app'],
    domain: 'gymos.app',
    sesFromAddress: 'no-reply@gymos.app',
    dbMinAcu: 0.5,                     // never pauses: members check in at 6 a.m.
    dbMaxAcu: 8,
    dbStandby: false,                  // decision: true gives ~30 s failover instead of ~10 min, for ~$66/month more
    enableDailyJob: false,             // turn on at cutover (BGM_AWS_DEPLOYMENT_GUIDE.md)
    monthlyBudgetUsd: 150,
    alertEmail: undefined,             // set before deploying
  },
}
