# BGM — 20-Device Test Report

Twenty test personas, each on a different emulated device, each doing a real journey for one role. Every step is checked against the database, not just the screen. Suite: `tests/e2e/devices.mjs`.

**Final result: 20/20 personas pass, 35/35 journey steps, 112 page checks with no horizontal overflow, no off-screen controls, no error screens and no page or console errors.**

Testing found **five real issues, all fixed**, and a list of smaller usability findings (below).

## How it was run

* Production build of the branch (`next build` + `next start`) against the Firebase emulators. No real customer data was involved.
* Headless Chromium with Playwright's device profiles: screen size, pixel density, touch, mobile user agent, and landscape where noted. Locale `en-IN` (`hi-IN` for #4), timezone Asia/Kolkata.
* Extra conditions on some personas:
  * a slow network (400 ms latency, 400 kbit/s);
  * a CPU slowed 4×;
  * 200% text size;
  * dark mode;
  * the connection dropped in the middle of a form.
* Personas run one after another on one seeded gym, so the counts they check are deterministic. Later personas build on earlier ones: #14 approves the member who signed up on #10, and #20 regenerates the QR code that the others used.

**Limits.** These are emulated devices in Chromium, not physical phones. iPhone profiles reproduce the screen and touch, but not Safari's engine. Camera scanning was replaced by opening the URL the QR code contains. Razorpay checkout was not exercised (no keys).

## Personas and results

| # | Device | Persona and journey | Result |
|---|---|---|---|
| 1 | iPhone SE (320 px) | Member: scan QR → today's workout → check in → Complete Session | Pass 3/3 |
| 2 | iPhone 13 Mini | Member with ₹1,500 dues: sees the gym's UPI ID, reports a UPI payment → pending, dues unchanged | Pass 2/2 |
| 3 | iPhone 16 Pro Max, dark mode | Member: uploads a profile photo; it persists after reload | Pass 1/1 |
| 4 | iPhone 15, Hindi locale, Devanagari name | Member: every portal page; 2 unread notifications, mark all read persists | Pass 2/2 |
| 5 | Pixel 7, slow network | Member: check-in and completion | Pass 3/3 |
| 6 | Galaxy S24 | Member with an expired membership: check-in refused, nothing recorded; expiry alert in portal | Pass 2/2 |
| 7 | Moto G4, CPU slowed 4× | Member with no fixed schedule: picks Back + Arms at the door | Pass 1/1 |
| 8 | Galaxy A55, 200% text, very long name | Member: billing, membership, schedule, profile; dues readable | Pass 2/2 |
| 9 | Galaxy Z Fold 7 cover screen | Member: opens the menu, signs out, protected pages redirect | Pass 1/1 |
| 10 | Galaxy Z Flip 7 | New member signs up from the join link → Pending; check-in says "Not approved yet" | Pass 2/2 |
| 11 | Pixel 9 Pro XL | Owner: adds a member through the 4-step wizard (plan, partial payment, schedule, review) | Pass 1/1 |
| 12 | iPhone 14 Pro, landscape | Owner: Live Traffic; occupancy = unique members inside, Chest demand counted separately | Pass 1/1 |
| 13 | iPad Mini | Owner: confirms a member's UPI payment → paid, dues cleared | Pass 1/1 |
| 14 | iPad Pro 11 | Owner: reviews and approves the sign-up from #10 → Active | Pass 1/1 |
| 15 | Galaxy Tab S9 | Owner: creates a plan; imports 2 members from CSV, nothing written before confirm | Pass 2/2 |
| 16 | Nexus 5 | New owner: signal lost at submit → plain-language error, no false success; retry creates exactly one gym | Pass 1/1 |
| 17 | Pixel 8a | Trainer: sees only assigned members, no money fields; edits a member's Monday workout | Pass 2/2 |
| 18 | iPhone 12 | Trainer with no members: empty states, all trainer pages, kept out of owner pages | Pass 3/3 |
| 19 | Desktop Safari profile | Super Admin: gyms, owners, subscriptions, system health, audit log | Pass 2/2 |
| 20 | Desktop Chrome | Owner at the front desk: analytics, logs; regenerates the QR → old code refused | Pass 2/2 |

## Bugs found and fixed

| # | Found on | Bug | Root cause | Fix | Severity |
|---|---|---|---|---|---|
| D1 | #17 Pixel 8a | On phones, a member with a long name pushed every card on the trainer's **Workout Schedules** page wider than the screen. The **Edit** buttons ended up off-screen, so the trainer could not edit any schedule | The page's grid had no column definition below the tablet breakpoint, so its single column grew to the full name and defeated the name's truncation | `grid-cols-1` and `min-w-0` on the grid and cards (`app/trainer/plans/plans-client.js`) | HIGH |
| D2 | #12 iPhone 14 Pro | React hydration error on the owner's **Live Traffic** page. The server-rendered HTML showed check-in times in UTC, 5½ hours off for Indian gyms | The shared `formatTime`/`formatDate` helpers, the Live Traffic "updated at" time and the dashboard activity feed formatted in the runtime's timezone: UTC on the server, local time in the browser | All four format in an explicit timezone (Asia/Kolkata, the app's default gym timezone); date-only values are formatted as calendar dates (`components/ui-kit.jsx`, `components/zone-demand.jsx`, `components/recent-activity.jsx`) | MEDIUM |
| D3 | #16 Nexus 5 | Losing signal while registering showed the raw browser error "Failed to fetch" | Network errors were displayed verbatim | "Couldn't reach BGM — check your internet connection and tap the button again." (`app/register/page.js`) | LOW |
| D4 | #6, #10, #20 | Every refused check-in was headed "Verification Failed", including a new member who is simply waiting for approval | One generic heading for all cases | Specific headings: *Not approved yet*, *Membership expired*, *QR code not valid*, *Connection problem*, *Can't check in* (`app/checkin/[gymCode]/page.js`) | LOW |
| D5 | #8 Galaxy A55, 200% text | The "I have paid — notify my gym" button label was cut off | The button could not wrap | The label wraps and the button grows (`app/portal/billing/billing-client.js`) | LOW |

The device check was also strengthened while doing this. It now flags any control pushed past the right edge of the screen, even when the page itself doesn't scroll sideways. D1 was invisible to the existing responsive suite for exactly that reason.

## Smaller findings, not fixed

These don't block anyone, but they are below the WCAG 2.2 minimum target size of 24×24 px for standalone controls:

| Where | Control | Size |
|---|---|---|
| Login | "← Back to website" link | 122×20 |
| Member home | "Edit schedule →" link | 91×15 |
| Owner dashboard | "Manage", "Live traffic →" links | ~20 px high |
| Registration | "Back to roles", "Sign in" | ~16 px high |
| Member and trainer profile | "Delete my account" button | 106×16 |
| Settings, schedule editor, import | Checkboxes and switches | 16–20 px |
| Notifications | "Mark all read" | 74×16 |

At 200% text size the page titles truncate ("Payment…") and the UPI ID field shows only part of the ID. The copy button next to it copies the full ID.

Recommended: give standalone text links and small buttons at least 24 px of tap height (`py-1` or `min-h-6`), and wrap checkboxes in their labels.

## Regression after the fixes

| Suite | Result |
|---|---|
| Device matrix (`devices.mjs`) | 20/20 personas, 35/35 steps, 112 page checks clean |
| Unit | 21/21 |
| Core end-to-end | 33/33 |
| Trainer | 20/20 |
| Razorpay webhook | 11/11 |
| Lifecycle | 24/24. One run had a timing failure in the suspended-owner check; that check now waits for the streamed redirect, as the trainer suite already did |
| Responsive | 446 checks, 0 problems |
| Lint, build | Clean |

## Running it

With the emulators and a production server running (see `BGM_TEST_REPORT.md`):

```bash
set -a; . tests/e2e/emulator.env; set +a; DEVICE_SHOTS=./device-shots node tests/e2e/devices.mjs
```

`DEVICE_ONLY=3,17` runs selected personas. `DEVICE_RESULTS` sets where the JSON results go.
