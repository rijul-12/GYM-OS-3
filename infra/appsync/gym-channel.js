// AppSync Events handlers for the /gym namespace (APPSYNC_JS runtime).
//
// Channels:
//   /gym/<gymId>/live    head-count and workout demand. Anyone signed in to that gym.
//   /gym/<gymId>/owner   who checked in or out, payments waiting for review. Owner only.
//
// Only the BGM server publishes (IAM). Subscribers are signed-in Cognito users
// whose gym and role were set by the server (custom attributes they cannot
// change themselves).
import { util } from '@aws-appsync/utils'

export function onSubscribe(ctx) {
  const parts = ctx.info.channel.path.split('/')   // ['', 'gym', '<gymId>', '<topic>']
  const gymId = parts[2]
  const topic = parts[3]
  const claims = (ctx.identity && ctx.identity.claims) || {}
  const role = claims['custom:role']
  if (role === 'super_admin') return
  if (!gymId || claims['custom:gym_id'] !== gymId || parts.length !== 4) util.unauthorized()
  if (topic === 'live') return
  if (topic === 'owner' && role === 'owner') return
  util.unauthorized()
}
