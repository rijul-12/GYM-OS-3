import * as cdk from 'aws-cdk-lib'
import { BgmStack } from '../lib/bgm-stack.mjs'
import { stages } from '../config.mjs'

const app = new cdk.App()
const stage = app.node.tryGetContext('stage')
if (!stages[stage]) throw new Error(`Pass -c stage=${Object.keys(stages).join('|')}`)
const config = stages[stage]
new BgmStack(app, `Bgm-${stage}`, {
  stage, config,
  env: { account: config.account || process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-south-1' },
  description: `BGM ${stage} (database, sign-in, files, live updates, e-mail, jobs, backups)`,
  terminationProtection: stage === 'production',
})
