# BGM on AWS — Live updates

Status: channels and their access rules are defined (`infra/appsync/`) and tested. **The app does not use them yet**; it still re-fetches pages on a timer.

## Today: polling, not real time

Eight screens call `router.refresh()` on a timer while visible: Live Traffic (15 s), the owner dashboard and live views (20 s), and payments, attendance logs, trainer home and member portal (30 s). Each refresh re-renders the page on the server.

That matters on the new Amplify, which counts every request against the plan. A front-desk tablet showing Live Traffic for 14 hours a day makes about **3,400 requests a day, about 100,000 a month, for one screen**. Ten such gyms use the whole 1 million requests of the Pro plan. (`BGM_AWS_AMPLIFY_MIGRATION.md` said earlier that no screen polled; that was wrong and is corrected there.)

## Target: push with AppSync Events

| Channel | Who can listen | What is sent | When |
|---|---|---|---|
| `/gym/<gymId>/live` | anyone signed in to that gym | `{ occupancy, demand: { Chest: 10, … }, at }`: counts only, no names | after every check-in, completion, auto-close, QR regeneration |
| `/gym/<gymId>/owner` | the gym's owner | `{ type: 'check_in' \| 'check_out' \| 'upi_claim' \| 'payment', memberId, … }` | same events + payments |
| `/user/<cognito sub>/notifications` | that user | `{ id, title, url }` | when a notification is created for them |

- **Only the server publishes** (IAM). The browser cannot send events.
- Rules (`onSubscribe` handlers) compare the channel's gym with the user's `custom:gym_id` and `custom:role`, which only the server can set. Wildcards and unknown topics are refused.
- **Events carry no authority.** On an event the screen re-reads from the server, or applies the counts. A missed event is fixed by the next page load. A slow safety refresh every 5 minutes covers dropped connections.
- The numbers come from `bgm.live_counts(gym)`: people counted once for occupancy, once per muscle group for demand, finished sessions never.

## Event flows

**Check-in.** The member confirms the workout. The server inserts the session (the unique index refuses a second live session), commits, reads `live_counts`, then publishes to `/live` and `/owner`. The dashboards update in about a second.

**Complete session.** The server sets `check_out_at` only where it is still null, so a second tap changes nothing. It commits, then publishes. Occupancy and demand drop.

**Auto-close.** The daily job, and the gym's own timeout check on page load, close sessions older than the limit. Each close publishes.

Publishing happens **after** commit and never fails the user's action. If publishing fails, the next refresh still shows the truth.

## Cost

$1 per million Event API operations and $0.08 per million connection minutes in Mumbai (AWS price list). For 100 gyms with one screen each open 14 hours a day and 60 check-ins per gym per day: about 2.5 million connection minutes and about 1 million operations a month, **about $1.30**. The Amplify requests it removes would otherwise exceed the Pro plan.
