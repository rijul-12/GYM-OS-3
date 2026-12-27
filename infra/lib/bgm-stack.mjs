// BGM on AWS — one stack per stage (staging, production), ideally each in its
// own AWS account. Everything that BGM runs on is defined here; nothing is
// created by hand in the console except what BGM_AWS_DEPLOYMENT_GUIDE.md lists
// (the Amplify app itself, DNS records at the registrar, SMS registration).
//
// Chosen to stay small:
//   * No API Gateway and no per-feature Lambdas: BGM's backend stays the
//     Next.js server code running on Amplify, now calling AWS services.
//   * No NAT gateway and no RDS Proxy: the app reaches Aurora through the RDS
//     Data API over HTTPS with IAM, so the database has no network path from
//     the internet and the app needs no VPC.
//   * No separate WAF: the new Amplify includes a managed firewall.
import * as cdk from 'aws-cdk-lib'
import { Duration, RemovalPolicy, Stack, CfnOutput } from 'aws-cdk-lib'
import * as ec2 from 'aws-cdk-lib/aws-ec2'
import * as rds from 'aws-cdk-lib/aws-rds'
import * as kms from 'aws-cdk-lib/aws-kms'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as cognito from 'aws-cdk-lib/aws-cognito'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as sm from 'aws-cdk-lib/aws-secretsmanager'
import * as appsync from 'aws-cdk-lib/aws-appsync'
import * as ses from 'aws-cdk-lib/aws-ses'
import * as sns from 'aws-cdk-lib/aws-sns'
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions'
import * as cw from 'aws-cdk-lib/aws-cloudwatch'
import * as cwa from 'aws-cdk-lib/aws-cloudwatch-actions'
import * as scheduler from 'aws-cdk-lib/aws-scheduler'
import * as backup from 'aws-cdk-lib/aws-backup'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import * as events from 'aws-cdk-lib/aws-events'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export class BgmStack extends Stack {
  constructor(scope, id, props) {
    super(scope, id, props)
    const { stage, config } = props
    const prod = stage === 'production'
    const keep = prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY
    cdk.Tags.of(this).add('app', 'bgm')
    cdk.Tags.of(this).add('stage', stage)

    // ------------------------------------------------------------ encryption key
    const key = new kms.Key(this, 'DataKey', {
      alias: `alias/bgm-${stage}`, enableKeyRotation: true, removalPolicy: RemovalPolicy.RETAIN,
      description: `BGM ${stage}: database, files, secrets and backups`,
    })

    // ------------------------------------------------------------ database
    // Isolated subnets only: no internet gateway route and no NAT. Nothing outside
    // AWS can open a connection to the database.
    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2, natGateways: 0,
      subnetConfiguration: [{ name: 'db', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 }],
    })
    const dbSg = new ec2.SecurityGroup(this, 'DbSg', { vpc, allowAllOutbound: false, description: 'BGM Aurora: no inbound rules; the app uses the Data API' })

    const db = new rds.DatabaseCluster(this, 'Db', {
      engine: rds.DatabaseClusterEngine.auroraPostgres({ version: rds.AuroraPostgresEngineVersion.VER_17_7 }),
      writer: rds.ClusterInstance.serverlessV2('writer', { publiclyAccessible: false }),
      readers: config.dbStandby ? [rds.ClusterInstance.serverlessV2('standby', { scaleWithWriter: true, publiclyAccessible: false })] : [],   // fast failover; doubles database compute
      serverlessV2MinCapacity: config.dbMinAcu, serverlessV2MaxCapacity: config.dbMaxAcu,
      enableDataApi: true,
      vpc, vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED }, securityGroups: [dbSg],
      defaultDatabaseName: 'bgm',
      credentials: rds.Credentials.fromGeneratedSecret('bgm_admin', { encryptionKey: key }),
      storageEncrypted: true, storageEncryptionKey: key,
      backup: { retention: Duration.days(prod ? 35 : 7), preferredWindow: '20:30-21:30' },   // 02:00–03:00 IST
      preferredMaintenanceWindow: 'Sun:21:30-Sun:22:30',
      deletionProtection: prod,
      removalPolicy: prod ? RemovalPolicy.SNAPSHOT : RemovalPolicy.DESTROY,
      cloudwatchLogsExports: ['postgresql'], cloudwatchLogsRetention: logs.RetentionDays.ONE_MONTH,
      iamAuthentication: false,
      parameters: { 'rds.force_ssl': '1', 'log_min_duration_statement': '1000', 'password_encryption': 'scram-sha-256' },
    })
    // Database logins used through the Data API. Created by db/migrations/0003 (see the deployment guide).
    const appSecret = new rds.DatabaseSecret(this, 'DbAppUser', { username: 'bgm_app_login', encryptionKey: key, excludeCharacters: '"@/\\\' ' })
    const workerSecret = new rds.DatabaseSecret(this, 'DbWorkerUser', { username: 'bgm_worker_login', encryptionKey: key, excludeCharacters: '"@/\\\' ' })

    // ------------------------------------------------------------ files (replaces Firebase Storage)
    const bucket = new s3.Bucket(this, 'Files', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true, versioned: true,
      encryption: s3.BucketEncryption.KMS, encryptionKey: key, bucketKeyEnabled: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      removalPolicy: keep, autoDeleteObjects: !prod,
      cors: [{ allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET], allowedOrigins: config.appOrigins, allowedHeaders: ['content-type', 'content-md5', 'x-amz-*'], maxAge: 3000 }],
      lifecycleRules: [
        { id: 'old-versions', noncurrentVersionExpiration: Duration.days(30) },
        { id: 'uploads-in-progress', abortIncompleteMultipartUploadAfter: Duration.days(1) },
        { id: 'import-files', prefix: 'imports/', expiration: Duration.days(30) },
      ],
    })

    // ------------------------------------------------------------ sign-in (replaces Firebase Auth)
    const fbKey = new sm.Secret(this, 'FirebaseWebApiKey', {
      description: 'Firebase web API key, used only by the user-migration trigger until Firebase is retired',
      encryptionKey: key,   // created with a random placeholder; set the real key after deploying (deployment guide, step 4)
    })
    const migrateFn = new lambda.Function(this, 'CognitoMigrateUser', {
      runtime: lambda.Runtime.NODEJS_22_X, architecture: lambda.Architecture.ARM_64, handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(here, '../lambda/cognito-migrate')),
      timeout: Duration.seconds(10), memorySize: 256,
      environment: { FIREBASE_KEY_SECRET_ARN: fbKey.secretArn, DB_CLUSTER_ARN: db.clusterArn, DB_SECRET_ARN: workerSecret.secretArn, DB_NAME: 'bgm' },
      logGroup: new logs.LogGroup(this, 'MigrateLogs', { retention: logs.RetentionDays.THREE_MONTHS, removalPolicy: RemovalPolicy.DESTROY }),
    })
    fbKey.grantRead(migrateFn); workerSecret.grantRead(migrateFn); db.grantDataApiAccess(migrateFn)

    const pool = new cognito.UserPool(this, 'Users', {
      userPoolName: `bgm-${stage}`,
      featurePlan: cognito.FeaturePlan.LITE,   // BGM needs none of the Essentials extras; Lite still has the migration trigger
      signInAliases: { email: true }, signInCaseSensitive: false,
      selfSignUpEnabled: true, autoVerify: { email: true },
      keepOriginal: { email: true },
      standardAttributes: { email: { required: true, mutable: true }, fullname: { required: false, mutable: true } },
      customAttributes: {
        legacy_uid: new cognito.StringAttribute({ mutable: false, maxLen: 128 }),   // Firebase uid = app_users.id
        gym_id: new cognito.StringAttribute({ mutable: true, maxLen: 64 }),       // set by the server only
        role: new cognito.StringAttribute({ mutable: true, maxLen: 16 }),         // set by the server only
      },
      passwordPolicy: { minLength: 8, requireLowercase: false, requireUppercase: false, requireDigits: false, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      deletionProtection: prod, removalPolicy: keep,
      lambdaTriggers: { userMigration: migrateFn },
      email: config.sesFromAddress ? cognito.UserPoolEmail.withSES({ fromEmail: config.sesFromAddress, fromName: 'BGM', sesRegion: this.region, sesVerifiedDomain: config.domain }) : undefined,
    })
    // Browsers may read gym and role but never set them; only the server (AdminUpdateUserAttributes) can.
    const readAttrs = new cognito.ClientAttributes().withStandardAttributes({ email: true, emailVerified: true, fullname: true }).withCustomAttributes('legacy_uid', 'gym_id', 'role')
    const writeAttrs = new cognito.ClientAttributes().withStandardAttributes({ fullname: true })
    const client = pool.addClient('Web', {
      generateSecret: false,
      authFlows: { userPassword: true, userSrp: false },   // USER_PASSWORD_AUTH is required for the migration trigger to see the password
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.hours(1), idTokenValidity: Duration.hours(1), refreshTokenValidity: Duration.days(14),
      enableTokenRevocation: true, readAttributes: readAttrs, writeAttributes: writeAttrs,
    })

    // ------------------------------------------------------------ live updates (replaces polling)
    const live = new appsync.EventApi(this, 'Live', {
      apiName: `bgm-live-${stage}`,
      authorizationConfig: {
        authProviders: [{ authorizationType: appsync.AppSyncAuthorizationType.USER_POOL, cognitoConfig: { userPool: pool } }, { authorizationType: appsync.AppSyncAuthorizationType.IAM }],
        connectionAuthModeTypes: [appsync.AppSyncAuthorizationType.USER_POOL],
        defaultSubscribeAuthModeTypes: [appsync.AppSyncAuthorizationType.USER_POOL],
        defaultPublishAuthModeTypes: [appsync.AppSyncAuthorizationType.IAM],   // only the server publishes
      },
      logConfig: { fieldLogLevel: appsync.AppSyncFieldLogLevel.ERROR, retention: logs.RetentionDays.ONE_MONTH },
    })
    live.addChannelNamespace('gym', { code: appsync.Code.fromAsset(path.join(here, '../appsync/gym-channel.js')) })
    live.addChannelNamespace('user', { code: appsync.Code.fromAsset(path.join(here, '../appsync/user-channel.js')) })

    // ------------------------------------------------------------ e-mail (replaces SMTP)
    let identity
    if (config.domain) {
      identity = new ses.EmailIdentity(this, 'MailDomain', { identity: ses.Identity.domain(config.domain), mailFromDomain: `mail.${config.domain}` })
    }
    const mailEvents = new ses.ConfigurationSet(this, 'MailEvents', { configurationSetName: `bgm-${stage}`, reputationMetrics: true, suppressionReasons: ses.SuppressionReasons.BOUNCES_AND_COMPLAINTS })

    // ------------------------------------------------------------ alerts, budget
    const alerts = new sns.Topic(this, 'Alerts', { displayName: `BGM ${stage} alerts`, masterKey: key })
    if (config.alertEmail) alerts.addSubscription(new subs.EmailSubscription(config.alertEmail))
    const alarm = (name, metric, threshold, desc) => new cw.Alarm(this, name, { metric, threshold, evaluationPeriods: 1, alarmDescription: desc, treatMissingData: cw.TreatMissingData.NOT_BREACHING }).addAlarmAction(new cwa.SnsAction(alerts))
    alarm('DbCapacityHigh', db.metricServerlessDatabaseCapacity({ period: Duration.minutes(15), statistic: 'Average' }), config.dbMaxAcu * 0.8, 'Aurora is close to its maximum capacity')
    alarm('DbCpuHigh', db.metricCPUUtilization({ period: Duration.minutes(15) }), 85, 'Aurora CPU above 85%')
    alarm('MigrateErrors', migrateFn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' }), 5, 'Sign-in migration trigger failing')
    new budgets.CfnBudget(this, 'Budget', {
      budget: { budgetName: `bgm-${stage}`, budgetType: 'COST', timeUnit: 'MONTHLY', budgetLimit: { amount: config.monthlyBudgetUsd, unit: 'USD' }, costFilters: { TagKeyValue: [`user:stage$${stage}`] } },
      notificationsWithSubscribers: config.alertEmail ? [50, 80, 100].map(threshold => ({
        notification: { notificationType: threshold === 100 ? 'FORECASTED' : 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold, thresholdType: 'PERCENTAGE' },
        subscribers: [{ subscriptionType: 'EMAIL', address: config.alertEmail }],
      })) : [],
    })

    // ------------------------------------------------------------ daily job (replaces Vercel Cron)
    const cronSecret = new sm.Secret(this, 'CronSecret', { encryptionKey: key, generateSecretString: { excludePunctuation: true, passwordLength: 48 } })
    const dailyFn = new lambda.Function(this, 'DailyJob', {
      runtime: lambda.Runtime.NODEJS_22_X, architecture: lambda.Architecture.ARM_64, handler: 'index.handler',
      code: lambda.Code.fromAsset(path.join(here, '../lambda/daily-job')),
      timeout: Duration.seconds(90), memorySize: 128, retryAttempts: 0,
      environment: { JOB_URL: `${config.appUrl}/api/cron/subscriptions`, CRON_SECRET_ARN: cronSecret.secretArn },
      logGroup: new logs.LogGroup(this, 'DailyLogs', { retention: logs.RetentionDays.THREE_MONTHS, removalPolicy: RemovalPolicy.DESTROY }),
    })
    cronSecret.grantRead(dailyFn)
    alarm('DailyJobFailed', dailyFn.metricErrors({ period: Duration.hours(24), statistic: 'Sum' }), 1, 'The daily subscription job failed')
    new scheduler.CfnSchedule(this, 'DailySchedule', {
      scheduleExpression: 'cron(30 1 * * ? *)', scheduleExpressionTimezone: 'UTC',   // 07:00 IST, as on Vercel
      flexibleTimeWindow: { mode: 'OFF' }, state: config.enableDailyJob ? 'ENABLED' : 'DISABLED',
      target: { arn: dailyFn.functionArn, roleArn: new iam.Role(this, 'SchedulerRole', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'), inlinePolicies: { invoke: new iam.PolicyDocument({ statements: [new iam.PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [dailyFn.functionArn] })] }) } }).roleArn, retryPolicy: { maximumRetryAttempts: 2 } },
    })

    // ------------------------------------------------------------ backups beyond Aurora's own
    const vault = new backup.BackupVault(this, 'Vault', { encryptionKey: key, removalPolicy: keep })
    const plan = new backup.BackupPlan(this, 'BackupPlan', { backupVault: vault })
    plan.addRule(new backup.BackupPlanRule({ ruleName: 'daily', scheduleExpression: events.Schedule.cron({ hour: '21', minute: '0' }), deleteAfter: Duration.days(prod ? 35 : 7) }))
    if (prod) plan.addRule(new backup.BackupPlanRule({ ruleName: 'monthly', scheduleExpression: events.Schedule.cron({ day: '1', hour: '22', minute: '0' }), moveToColdStorageAfter: Duration.days(30), deleteAfter: Duration.days(8 * 365) }))   // 8 years: Indian financial record retention
    plan.addSelection('DataAndFiles', { resources: [backup.BackupResource.fromRdsDatabaseCluster(db), backup.BackupResource.fromArn(bucket.bucketArn)] })

    // ------------------------------------------------------------ the web app's runtime role (Amplify)
    // Least privilege: replaces the PowerUserAccess role Amplify creates by default.
    const appRole = new iam.Role(this, 'AmplifyAppRole', {
      roleName: `bgm-${stage}-amplify`,
      assumedBy: new iam.ServicePrincipal('amplifygen3.amazonaws.com', { conditions: {
        StringEquals: { 'aws:SourceAccount': this.account },
        ArnLike: { 'aws:SourceArn': `arn:aws:amplifygen3:${this.region}:${this.account}:app/${config.amplifyAppId}/environment/*` },
      } }),
      description: 'BGM web app (Next.js server code on Amplify)',
    })
    db.grantDataApiAccess(appRole)             // rds-data:* on this cluster only
    appSecret.grantRead(appRole); workerSecret.grantRead(appRole)
    bucket.grantReadWrite(appRole); bucket.grantDelete(appRole)
    cronSecret.grantRead(appRole)
    appRole.addToPolicy(new iam.PolicyStatement({ actions: ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminGetUser', 'cognito-idp:AdminUpdateUserAttributes', 'cognito-idp:AdminDisableUser', 'cognito-idp:AdminEnableUser', 'cognito-idp:AdminDeleteUser', 'cognito-idp:AdminUserGlobalSignOut', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminResetUserPassword', 'cognito-idp:ListUsers'], resources: [pool.userPoolArn] }))
    appRole.addToPolicy(new iam.PolicyStatement({ actions: ['appsync:EventPublish'], resources: [`${live.apiArn}/channelNamespace/*`] }))
    appRole.addToPolicy(new iam.PolicyStatement({ actions: ['appsync:EventConnect'], resources: [live.apiArn] }))
    appRole.addToPolicy(new iam.PolicyStatement({ actions: ['ses:SendEmail', 'ses:SendRawEmail'], resources: ['*'], conditions: config.sesFromAddress ? { StringEquals: { 'ses:FromAddress': config.sesFromAddress } } : undefined }))
    appRole.addToPolicy(new iam.PolicyStatement({ actions: ['sms-voice:SendTextMessage'], resources: ['*'] }))

    // ------------------------------------------------------------ what the app needs to know (not secrets)
    const out = (name, value) => new CfnOutput(this, name, { value })
    out('DbClusterArn', db.clusterArn); out('DbAppSecretArn', appSecret.secretArn); out('DbWorkerSecretArn', workerSecret.secretArn); out('DbAdminSecretArn', db.secret.secretArn)
    out('FilesBucket', bucket.bucketName); out('UserPoolId', pool.userPoolId); out('UserPoolClientId', client.userPoolClientId)
    out('LiveHttpEndpoint', live.httpDns); out('LiveRealtimeEndpoint', live.realtimeDns)
    out('AmplifyRoleArn', appRole.roleArn); out('CronSecretArn', cronSecret.secretArn); out('FirebaseKeySecretArn', fbKey.secretArn)
    out('SesConfigurationSet', mailEvents.configurationSetName); out('AlertsTopic', alerts.topicArn)
    if (identity) identity.dkimRecords.forEach((r, i) => out(`DkimRecord${i + 1}`, `${r.name} CNAME ${r.value}`))
  }
}
