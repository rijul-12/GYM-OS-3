// Checks the synthesized CloudFormation for the security properties BGM relies on.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as cdk from 'aws-cdk-lib'
import { Template, Match } from 'aws-cdk-lib/assertions'
import { BgmStack } from '../lib/bgm-stack.mjs'
import { stages } from '../config.mjs'

const synth = stage => {
  const app = new cdk.App()
  const config = { ...stages[stage], alertEmail: 'alerts@example.com' }
  return Template.fromStack(new BgmStack(app, `T-${stage}`, { stage, config, env: { account: '111122223333', region: 'ap-south-1' } }))
}
const prod = synth('production')
const staging = synth('staging')

test('the database is private, encrypted, Data API only, and protected in production', () => {
  prod.hasResourceProperties('AWS::RDS::DBCluster', { StorageEncrypted: true, EnableHttpEndpoint: true, DeletionProtection: true, BackupRetentionPeriod: 35, Engine: 'aurora-postgresql' })
  for (const [, r] of Object.entries(prod.findResources('AWS::RDS::DBInstance'))) assert.equal(r.Properties.PubliclyAccessible, false)
  prod.resourceCountIs('AWS::EC2::NatGateway', 0)
  prod.resourceCountIs('AWS::EC2::InternetGateway', 0)
  const sgs = prod.findResources('AWS::EC2::SecurityGroup')
  for (const [, sg] of Object.entries(sgs)) assert.equal((sg.Properties.SecurityGroupIngress || []).length, 0)
})

test('staging can sleep when idle; production never does', () => {
  staging.hasResourceProperties('AWS::RDS::DBCluster', { ServerlessV2ScalingConfiguration: { MinCapacity: 0, MaxCapacity: 2 }, DeletionProtection: false })
  prod.hasResourceProperties('AWS::RDS::DBCluster', { ServerlessV2ScalingConfiguration: { MinCapacity: 0.5, MaxCapacity: 8 } })
})

test('the file bucket is private, encrypted, versioned and HTTPS-only', () => {
  prod.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
    VersioningConfiguration: { Status: 'Enabled' },
    BucketEncryption: { ServerSideEncryptionConfiguration: [Match.objectLike({ ServerSideEncryptionByDefault: Match.objectLike({ SSEAlgorithm: 'aws:kms' }) })] },
  })
  prod.hasResourceProperties('AWS::S3::BucketPolicy', { PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]) } })
})

test('Cognito keeps passwords through the migration trigger, and browsers cannot set role or gym', () => {
  prod.hasResourceProperties('AWS::Cognito::UserPool', { LambdaConfig: { UserMigration: Match.anyValue() }, DeletionProtection: 'ACTIVE' })
  const [client] = Object.values(prod.findResources('AWS::Cognito::UserPoolClient'))
  assert.ok(client.Properties.ExplicitAuthFlows.includes('ALLOW_USER_PASSWORD_AUTH'))
  assert.ok(!client.Properties.WriteAttributes.some(a => a === 'custom:role' || a === 'custom:gym_id'))
})

test('the app role trusts only this Amplify app and holds no broad permissions', () => {
  const roles = prod.findResources('AWS::IAM::Role', { Properties: { RoleName: 'bgm-production-amplify' } })
  const [role] = Object.values(roles)
  const stmt = role.Properties.AssumeRolePolicyDocument.Statement[0]
  assert.equal(stmt.Principal.Service, 'amplifygen3.amazonaws.com')
  assert.ok(stmt.Condition.StringEquals['aws:SourceAccount'])
  assert.equal(JSON.stringify(role.Properties.ManagedPolicyArns || []), '[]')
  const policies = Object.values(prod.findResources('AWS::IAM::Policy')).filter(p => JSON.stringify(p.Properties.Roles).includes('AmplifyAppRole'))
  const actions = policies.flatMap(p => p.Properties.PolicyDocument.Statement.flatMap(s => [].concat(s.Action)))
  assert.ok(!actions.some(a => a === '*' || /^[a-z0-9-]+:\*$/.test(a) && !a.startsWith('rds-data')), actions.join(','))
})

test('Cognito uses the Lite plan; a standby database exists only when asked for', () => {
  prod.hasResourceProperties('AWS::Cognito::UserPool', { UserPoolTier: 'LITE' })
  prod.resourceCountIs('AWS::RDS::DBInstance', 1)
  const app = new cdk.App()
  const t = Template.fromStack(new BgmStack(app, 'T-standby', { stage: 'production', config: { ...stages.production, dbStandby: true }, env: { account: '111122223333', region: 'ap-south-1' } }))
  t.resourceCountIs('AWS::RDS::DBInstance', 2)
})

test('the key rotates, backups exist, and only the server can publish live updates', () => {
  prod.hasResourceProperties('AWS::KMS::Key', { EnableKeyRotation: true })
  prod.resourceCountIs('AWS::Backup::BackupPlan', 1)
  prod.hasResourceProperties('AWS::AppSync::Api', { EventConfig: Match.objectLike({ DefaultPublishAuthModes: [{ AuthType: 'AWS_IAM' }] }) })
})
