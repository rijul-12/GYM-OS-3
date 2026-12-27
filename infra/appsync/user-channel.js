// AppSync Events handlers for the /user namespace: /user/<cognito sub>/notifications.
// A user can listen only to their own channel.
import { util } from '@aws-appsync/utils'

export function onSubscribe(ctx) {
  if (ctx.info.channel.path !== `/user/${ctx.identity.sub}/notifications`) util.unauthorized()
}
