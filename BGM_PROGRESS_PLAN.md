# BGM Progress — Phase 1 audit and plan

_"Your strength. Your progress."_ This is an audit only. No code has been changed.

## 1. What exists today

| Area | What the repository actually has |
|---|---|
| Stack | Next.js 15 (App Router), React 18, Tailwind and shadcn, Framer Motion, Recharts 2.15. Every data operation is a **server action** using the Firebase Admin SDK. Browsers never touch the database (the Firestore and Storage rules deny all). |
| Database | Cloud Firestore is still the only live database. The AWS move so far is **hosting only**; Aurora PostgreSQL is designed (`BGM_AWS_DATABASE_SCHEMA.md`) but not built. |
| Auth and roles | Signed session cookie. `authorize(role)`, `getMemberForSession()`, `getTrainerForSession()`, `isMemberAssignedToTrainer()` and `getGymScopedDoc()` in `lib/server/session.js` enforce role, gym and assignment on the server. The middleware protects `/portal/*` for members. |
| Member portal | `components/portal-shell.jsx`: 8 menu items and 5 bottom tabs (Home, Live, Plan, Pay, Me). Pages are under `app/portal/*`. |
| Workout schedule | `lib/domain/schedule.js`: the weekly plan stores **muscle groups only** (Chest, Back, Legs, Shoulders, Arms, Core). It is shared with QR check-in, Live Traffic and the trainer plans page. |
| Attendance | `attendance` docs hold the check-in, check-out and chosen muscle groups. They feed live occupancy and workout demand. |
| Existing "progress" | **Trainer-only** page `app/trainer/progress`. A trainer records body weight, bench, squat and deadlift into an array `progress_history` on the member document. Members cannot log anything themselves. |
| GymAI | `actions/db/insights.js` builds insights from rules over real records, with **no generative model**, so nothing is invented. |
| Building blocks | Design tokens and `ui-kit` (Card, Stat, Empty, Modal, Field), `lib/chart-theme.js`, toasts, feature flags (`lib/server/flags.js`), error tracking, audit log, and account deletion (`lib/server/deletion.js`). |

**Nothing today records sets, reps or per-exercise history**, so BGM Progress is new rather than a rebuild.

## 2. Data design

All database calls go through **one storage module** (`lib/server/progress/store.js`). All the maths (personal bests, units, estimated 1RM, insights) lives in **pure functions** (`lib/domain/progress/*`) that never touch Firebase. Moving to Aurora later means rewriting only the storage module. The matching PostgreSQL tables will be added to `BGM_AWS_DATABASE_SCHEMA.md`.

Canonical units are stored once: **kg, metres and seconds**. Each set also keeps the unit the member typed, so the display stays exact. Changing the unit preference never changes stored data or PBs.

| Firestore collection (future SQL table) | Contents |
|---|---|
| Built-in library (code, `lib/domain/progress/library.js`) | About 95 exercises from the brief, each with a stable id (e.g. `chest.barbell-bench-press`), category, equipment, exercise type, load mode, primary and secondary muscles, steps, common mistakes, safety notes and tips. Kept in code so it is versioned, works offline and needs no seeding. |
| `exercises` | Exercises added by the Super Admin (`scope: global`), and members' own custom exercises (`scope: member`, `memberId`, `gymId`). Admin edits to a built-in exercise are stored here as an override. |
| `workout_sessions` | One workout: `memberId`, `gymId`, `date` (gym-local day), optional link to that day's check-in, notes, `requestId` (duplicate-save guard), `version`, timestamps. It holds **entries**, each with an exercise id and a snapshot of the name and type, plus **sets**. Each set has its own id and fields: weight, reps, RPE, warm-up flag, added load, assistance, duration and distance. In SQL this becomes three tables: sessions, entries and sets. |
| `personal_records` | Current best per member × exercise × record type, with the source session and set. |
| `progress_achievements` | History of every PB set: new value, previous value, improvement, date, and source set. It is kept when a better PB arrives. If the source workout is edited or deleted, the PB is **voided, not erased**. |
| `progress_prefs/{memberId}` | Units (kg or lb, km or mi), and whether the member shares their progress with their trainer (off by default). |

**How each exercise type is logged** (so not every exercise asks for "weight × reps"):

| Type | Inputs | Example |
|---|---|---|
| Barbell | total weight **including the bar** (the form says so) × reps | Bench press 60 kg × 8 |
| Dumbbell | weight **per dumbbell** × reps; the combined weight is also shown | 17.5 kg each × 10 |
| Machine / cable | stack weight × reps | Lat pulldown 45 kg × 12 |
| Bodyweight | reps, plus optional added load | Pull-ups +5 kg × 6 |
| Assisted | **assistance** weight × reps, stored separately | Assisted pull-ups −20 kg × 8 |
| Time-based | duration | Plank 1:30 |
| Cardio and distance | duration and distance | Treadmill 20 min · 3.2 km |

**Personal-best engine.** PBs are always **recalculated from saved workouts** whenever a workout for that exercise is saved, edited or deleted, so they cannot drift out of step. Warm-up sets and incomplete sets never count. Record types are kept separate:
- **Weight-based:** heaviest weight; most reps at each weight; estimated 1RM. The estimate uses the Epley formula from sets of 1–12 reps and is always labelled "estimate".
- **Bodyweight:** most reps; heaviest added load.
- **Assisted:** least assistance at 5 or more reps.
- **Time-based:** longest duration.
- **Cardio and distance:** longest distance and longest duration.

**Duplicate and concurrency safety:**
- Each save carries a `requestId`, and a second save with the same id is ignored, so a double tap or retry never creates two workouts.
- Edits use a `version` check inside a transaction, so if two tabs edit at once, the second is told to reload.
- PB recalculation runs in the same transaction.

**Indexes:** one composite index, on `workout_sessions` by member and date. It's a one-line Cloud Shell command for you, like the earlier indexes.

## 3. Privacy (enforced on the server, not only hidden in the UI)

- **Member:** sees and edits only their own records. Every query is filtered by the signed-in member's id and gym on the server.
- **Owner:** **no access** to detailed workout logs.
- **Trainer:** read-only, and only when the member has turned on "Share my progress with my trainer" **and** the trainer is still assigned. Turning it off removes access immediately.
- **Super Admin:** manages the global exercise library and sees counts only, never members' logs.
- **Account deletion** (`lib/server/deletion.js`) is extended to remove the member's sessions, PBs, achievements, custom exercises and preferences.

## 4. Screens

New routes under `/portal/progress`, inside the existing portal layout and design system:

| Section | Route | Highlights |
|---|---|---|
| Overview | `/portal/progress` | Workouts this week, current streak, PB count, recently improved exercises, a weekly-frequency chart, a "Log workout" button, and a friendly empty state. |
| Log Workout | `/portal/progress/log` | Built for use between sets: today's planned muscle groups first, then recent exercises. "Same as last time" pre-fills sets, "+ Set" copies the previous set, and big number fields use the phone's number pad. The draft saves on the phone, so a dropped connection loses nothing. A PB celebration shows old value, new value and improvement. |
| Exercise Library | `/portal/progress/exercises` | Search, category filters, the member's custom exercises, and "+ Custom exercise". |
| Exercise page (tips and analytics) | `/portal/progress/exercises/[id]` | Muscles, equipment, steps, mistakes and safety. A chart for **this exercise only** (top working weight, reps, estimated 1RM, PB markers) with 7d / 30d / 90d / 6m / 1y / All filters. "Improve your performance" insights come only from the member's records (e.g. "Reps went up at the same weight across your last 3 sessions"). There is no AI call, so it always works. |
| Personal Bests | `/portal/progress/records` | All current PBs by category, with the date and a link to the source workout, plus the achievement timeline. |
| Workout History | `/portal/progress/history` | Workouts by date, with editing and deleting (deleting asks for confirmation). |

**Navigation:** "BGM Progress" is added to the side menu. On phones, the bottom bar has room for 5 tabs; I propose **Home · Live · Progress · Plan · Me**, with Payments staying in the menu (the Home page already shows dues). See decision 1.

**Rollout:** the whole feature sits behind a new feature flag, `bgm_progress`, so it can go to one gym first and be switched off instantly.

## 5. Conflicts and risks

| Item | Handling |
|---|---|
| The trainer's existing "Progress" page also uses the word progress. | Left untouched. A trainer viewing a sharing member sees their BGM Progress there as an extra read-only section. |
| Firestore still holds all data. | Isolated behind one storage module, and the SQL design is documented. No new Firebase features are used (no listeners, no client SDK access). |
| Exercise guidance quality and safety. | General, conservative guidance with no medical claims, no "test your max" prompts, and a line suggesting members ask their gym's trainer. **I'm not a certified coach, so please have a trainer read the tips before launch.** |
| Timezone. | Workout dates use the **gym's** time zone (the same lesson as the Renew-form date issue). |
| Bundle size. | Recharts is already in use; nothing new is added. Progress pages load only when opened. |
| AWS settings size limit. | No new settings are needed. |

## 6. Plan (each phase: build, test, put on the test site, then ask before publishing)

| Phase | Work |
|---|---|
| 2 | Data layer: domain logic (units, PB engine, estimated 1RM), storage module, server actions with privacy checks, flag, deletion, index; unit tests. |
| 3 | Exercise library (≈95 exercises with content), custom exercises, logging screen, history with edit/delete. |
| 4 | Personal-best engine wired in, PB celebrations, Personal Bests page, charts and overview. |
| 5 | Exercise pages with tips and record-based insights. |
| 6 | Portal navigation, trainer read-only view (with consent), Super Admin library management. |
| 7 | Tests: new end-to-end suite (logging, multiple sets, edit/delete, PB maths, units, duplicate saves, privacy across member, trainer, owner and other gyms), plus all existing suites, the layout test and the 20-device test. |

## 7. Decisions for you

1. **Phone bottom bar:** Home · Live · **Progress** · Plan · Me (Payments moves to the menu only). The alternative is to keep it as it is and put Progress only in the menu.
2. **Trainer access:** off until each member turns on sharing (recommended, and as the brief says). The alternative is on by default with an option to turn it off.
