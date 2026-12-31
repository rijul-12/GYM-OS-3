# BGM Website Studio — Phase 1 audit and Phase 2 architecture proposal

Status: **proposal only, no code changed.** Written from the repository on branch `claude/bgm-production-readiness-kzs130` (main at `c915be6`) and the current AWS Amplify documentation.

---

## 1. Audit: what exists today

### Hosting and infrastructure (verified)
- **Next.js 15.5 App Router** on **AWS Amplify Hosting**, app `gym-os-3`, region ap-south-1. Production `https://gym-os-3.amplify.app` (from `main`); test site `https://preview-thuj--gym-os-3.amplify.app` (built only while a pull request is open).
- **Data, auth and files are still Firebase**: Firestore (Admin SDK in server actions only; client rules deny everything), Firebase Auth (custom claims `role` + `gymCode`), Firebase Storage (server-side uploads only, `storage.rules` deny all). The "full AWS migration" documents describe a target; nothing has moved to Aurora, Cognito or S3 yet.
- **No domain is owned.** `gymos.app` belongs to a third party. Every link uses `NEXT_PUBLIC_APP_URL` (the Amplify address).
- **AWS Amplify domain limits (from the current docs):** wildcard domains such as `*.example.com` are **not supported**; an app can have **up to 100 custom domains** (quota, raisable); each domain gets an automatic ACM certificate; DNS can be Route 53, Amplify-managed (nameserver delegation) or external (owner adds records at GoDaddy etc.).

### Tenancy and auth (verified)
- Gym id = `gymCode` (e.g. `GYM-AB12`), also the doc id in `gyms`, `gym_settings`, `gym_subscriptions`.
- Every server action re-derives the gym from the signed session (`ownerContext()`, `getGymScopedDoc`); client-supplied gym ids are never trusted. The same pattern will be used here.
- Audit log (`audit()`), notifications (`notify()` with role/gym targeting, real unread counts), rate limiter (`hit()`), feature flags (`isEnabled()`), error tracking all exist and will be reused.

### Data Website Studio can reuse (verified)
| Need | Existing source | Notes |
|---|---|---|
| Gym name, phone, email, address | `gyms`, `gym_settings` (Branding page: `gymName`, `logoText`, `primaryColor`, `accentColor`, `phone`, `email`, `address`) | **No logo image upload exists** — only 1–3 letter initials. Studio adds logo/favicon upload. |
| Membership plans | `plans` (`name`, `price`, `cycle`, `features[]`, `popular`) | Website shows the real plans and prices; owner picks which to show and can add a short offer line. |
| Trainers | `trainers` (`name`, `photoURL`, `specialization`, `experience`, `bio`) | Owner chooses which trainers appear; nothing about a trainer is public until the owner ticks them. |
| Opening hours, facilities, gallery, about text | — | New (website content). |
| Member onboarding | `createMember()` (owner adds a member with plan, payment, optional trainer; sends an invite e-mail to set a password) and `processMemberRegistration()` + `approveMember()` (self sign-up with gym code → PENDING → owner approves) | **Website applications convert through `createMember()`**, so no second member system is created. Duplicate check: same gym + same e-mail or phone. |
| Image upload | `actions/db/storage.js` (server validates type/size, writes to Firebase Storage under a fixed path, returns a tokenised URL) | Reused for gallery, logo, hero and favicon, under `websites/{gymId}/…`. |
| Public gym data | `getPublicGyms()` (names only, opt-in `publicDisplay`) | Nothing else about a gym is public today. |

### Payments (verified) — important constraint
- Razorpay uses **one platform key pair** (`NEXT_PUBLIC_RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`) for everything. Money paid through it lands in **BGM's** Razorpay account, not the gym's.
- Gyms can show a **UPI ID** to their own members; those payments stay `PENDING_VERIFICATION` until the owner confirms.
- Therefore **"pay online when you apply on the gym's website" cannot send money to the right gym today.** Doing it properly needs Razorpay Route (linked accounts per gym, KYC per gym) or per-gym Razorpay keys — a business and Razorpay-approval decision, not just code.

### What does not exist
Any public per-gym page, slugs, page/section content model, publishing/versioning, enquiry/lead storage, visitor analytics, logo upload, host-based routing in `middleware.js`, or spam protection on public forms beyond rate limits.

---

## 2. Proposed architecture

### 2.1 One website engine, many gyms
- A single public route renders every gym's site from data: `app/(site)/s/[slug]/[[...path]]`. No per-gym code, builds or stacks.
- **Content model** (one JSON document per gym, versioned):
  - `branding`: colours, font pairing (from a fixed list), light/dark, button style, logo, favicon.
  - `pages[]`: `home`, `about`, `plans`, `trainers`, `gallery`, `facilities`, `contact`, plus custom pages. Each page: `slug`, `title`, `seo{title, description, image}`, `sections[]`.
  - `sections[]`: `{ id, type, enabled, props }` from a fixed catalogue: Hero, About/Story, Facilities, Plans, Trainers, Gallery, Opening hours, Contact + map, Call-to-action band, FAQ, Text block, Join form. Owners add, remove, hide, reorder and edit; there is no free-form code or HTML (text only, so nothing can inject scripts).
- **Live data stays live:** Plans and Trainers sections reference real `plans` / `trainers` records (owner picks which). Prices on the site always match the gym's actual prices.

### 2.2 Five templates that are genuinely different
Templates share the content model but each has its **own section components, layout rhythm and type scale**, not just colours:
1. **Premium Fitness** — dark, full-bleed photo hero, oversized condensed headings, glass plan cards.
2. **Modern Fitness Club** — light, split hero with stats strip, card grid plans with a "most popular" highlight.
3. **Strength & Bodybuilding** — near-black and steel, poster-style uppercase type, diagonal section breaks, big-number facility list.
4. **Minimal Wellness** — warm off-white, serif headings, generous whitespace, soft rounded photos, calm motion.
5. **Sports & Fitness Studio** — energetic accent colours, asymmetric bento grid, schedule/trainer-first layout.

All: responsive from 320 px, semantic HTML, `next/image` with lazy loading and fixed aspect ratios (no layout shift), reduced-motion support, AA contrast checked per template palette. Switching template keeps all content.

### 2.3 Website Studio (owner dashboard)
New owner nav item **Website Studio** with: Overview, Template, Editor (pages and sections), Branding, Plans, Gallery, Trainers, Enquiries, SEO, Domain, Preview, Publish.
- **Editor:** left panel lists sections (drag or up/down buttons, show/hide toggle, add/remove); right panel is a **live preview iframe** with Desktop / Tablet / Phone widths rendering the **draft** through the same template code as the public site.
- **Saving:** autosave 1.5 s after typing stops, plus a Save button; "Unsaved changes" / "Saved" indicator; a local copy in the browser so a refresh or lost connection never loses edits; version number on the draft so two open tabs can't silently overwrite each other.
- **Overview shows only real numbers:** status (Draft / Live / Unpublished), URL, last published time, enquiries total / pending, recent applications. **Visitor count:** a simple server-side daily counter per gym (no cookies, no personal data). Shown as "Visits (counted since …)" — or hidden if you prefer not to count at all.

### 2.4 Publishing and versions
Draft → Preview → **Publish (confirmation dialog)** → Live.
- Publishing copies the draft into a numbered, immutable **version**; the live site always reads the live version, so editing never changes the public site until you publish.
- **History** lists versions (who, when); **Roll back** republishes an older version.
- **Unpublish** shows a neutral "This website is not available" page (HTTP 404/410 with `noindex`), never draft content.
- Public pages are cached and refreshed on publish via Next.js cache tags (`revalidateTag('site:<gymId>')`). To verify on Amplify during Phase 4; fallback is short-lived caching.

### 2.5 Website addresses — recommended in stages
Because you don't own a domain yet and Amplify has no wildcard support:
- **Stage A (now, free):** every gym gets `https://gym-os-3.amplify.app/s/<slug>` (and later the same path on your own domain). Slugs are unique, 3–40 lowercase letters/digits/hyphens, reserved-word protected (`admin`, `api`, `login`, `portal`, `www`, `bgm`, …), and reserved atomically so two gyms can't take the same one.
- **Stage B (after you buy a BGM domain, e.g. `bgm.fit`):** gym sub-addresses like `ironhouse.bgm.fit`. Without wildcards, each gym sub-address is added to Amplify as its own domain (counts toward the 100-per-app limit, which AWS can raise). Alternative for large scale: a CloudFront distribution with a wildcard certificate in front of Amplify — needs a proof-of-concept first.
- **Stage C (custom domains, e.g. `www.ironhouse.in`):** the owner enters the domain → BGM validates it and checks no other gym has it → shows the exact DNS records → BGM adds it to Amplify (by API, with a narrowly-scoped AWS key stored as an Amplify secret, or by you in the console at first) → Amplify verifies DNS and issues HTTPS → status shown (Pending / Verifying / Active / Failed) → removable.
- **Tenant resolution is always server-side:** `middleware.js` looks at the request's host; the main app host behaves as today; any other host is rewritten internally to the site route, and the server looks up the **verified, active** domain → gym mapping. A `?gym=` style parameter is never used, and slug pages only ever load the gym that owns that slug.

### 2.6 Enquiries and enrolment
- Buttons on the site: **Join now** (applies for a chosen plan), **Book a visit**, **Contact**. All open one accessible form: name, phone, e-mail, date of birth (optional unless the owner requires it), plan (the gym's real plans), preferred start date, message, consent to the gym's privacy terms.
- **Spam protection without third-party trackers:** rate limits per IP and per gym, a hidden honeypot field, a minimum fill time, length limits and phone/e-mail validation. (Cloudflare Turnstile or reCAPTCHA can be added later if spam appears.)
- On submit: saved under that gym only with an application ID (e.g. `APP-7K3P9Q`), status **PENDING_REVIEW**, the visitor sees a confirmation with the ID, and the owner gets a real BGM notification (and an e-mail).
- **Enquiries page (owner):** search, status filter, date sort, details, internal notes (never public), call / WhatsApp / e-mail buttons, statuses PENDING_REVIEW → CONTACTED → APPROVED / REJECTED → PAYMENT_PENDING → PAID → CONVERTED_TO_MEMBER.
- **Convert to member:** opens the existing Add-member flow pre-filled (plan, start date, payment recorded or due). It calls `createMember()`, which sends the usual invite e-mail. The application stores the new `memberId`; a second conversion is blocked, and if a member with the same e-mail/phone already exists the owner is offered "link to existing member" instead.

### 2.7 Payments — recommendation
- **Version 1: no online payment on the public website.** Applications are enquiries. After conversion the member pays exactly as today (cash/UPI recorded by the owner, or UPI shown inside the member portal, pending owner confirmation). PAYMENT_PENDING / PAID on the application mirror the member's real payment record — never a front-end success message.
- **Later (separate project):** Razorpay Route with a linked account per gym, so website payments go to the right gym and are verified by the existing signed webhook flow. Needs your business decision and Razorpay approval/KYC per gym.

### 2.8 SEO
Per page: title, description, Open Graph image, canonical URL (custom domain when active, otherwise the BGM address); per site: `sitemap.xml` and `robots.txt` (only published pages; unpublished sites are `noindex`); `LocalBusiness`/`ExerciseGym` structured data built only from fields the owner actually filled in; required alt text on gallery images; defaults generated from the gym's own name and city so two gyms never share metadata.

### 2.9 Data model (Firestore today; same shape maps to PostgreSQL later)
| Collection | Key fields |
|---|---|
| `gym_websites/{gymId}` | `slug`, `templateId`, `status` (draft/live/unpublished), `draft` (content JSON), `draftVersion`, `liveVersionId`, `publishedAt`, `updatedAt/By` |
| `website_versions/{id}` | `gymId`, `number`, `content`, `templateId`, `publishedBy`, `publishedAt` |
| `website_slugs/{slug}` | `gymId` (created in a transaction, so a slug can have only one owner) |
| `website_domains/{domain}` | `gymId`, `status`, `dnsRecords`, `verifiedAt`, `lastCheckedAt`, `error` |
| `website_media/{id}` | `gymId`, `storagePath`, `url`, `width`, `height`, `alt`, `caption`, `order` |
| `website_enquiries/{id}` | `gymId`, `applicationId`, `type` (join/visit/contact), applicant fields, `planId`, `status`, `memberId`, `source`, `createdAt` |
| `website_enquiry_notes/{id}` | `gymId`, `enquiryId`, `text`, `authorUid`, `createdAt` |
| `website_visits/{gymId}_{YYYY-MM-DD}` | `count` |

All reads/writes are server-side with the gym from the session (owner) or from the verified slug/domain (public). Public code paths read only `website_versions` of a live site plus the gym's selected plans/trainers — never drafts, enquiries, notes, members or payments. Member/gym deletion will be extended to clean these collections. No existing collection changes shape; nothing destructive.

### 2.10 Security summary
Owner-only actions with session-derived gym and audit logging (publish, unpublish, rollback, domain changes, enquiry status changes, conversion); public form hardening as in 2.6; text-only content (no HTML), escaped everywhere; uploads validated on the server by real file signature, max 5 MB, re-encoded and resized; Storage stays closed to direct client access; feature flag `website_studio` so it can be switched off instantly.

---

## 3. Risks and dependencies
| Risk | Impact | Mitigation |
|---|---|---|
| No owned domain | Only `…amplify.app/s/<slug>` addresses until you buy one | Stage A works now; B/C after purchase |
| Amplify: no wildcard, 100 domains per app | Sub-addresses and custom domains need per-domain setup | API automation + quota increase; CloudFront PoC if you exceed it |
| Single Razorpay account | Website payments would go to BGM, not the gym | No online payment in v1; Razorpay Route later |
| Next.js cache tags on Amplify | Publish might take longer to appear | Verify in Phase 4; fall back to short caching |
| Size of the feature | Many new screens | Phased delivery behind a feature flag; each phase tested and shown on the test site first |
| Firebase → AWS data migration still pending | New collections add to the migration list | Same table shapes documented above |

## 4. Proposed delivery order
1. **Phase 3 – Studio:** data model, slug claim, Template picker, Editor with live preview, Branding (logo/favicon upload), Gallery, Plans/Trainers selection, draft autosave.
2. **Phase 4 – Public sites:** five templates, `/s/<slug>` rendering, publish / unpublish / history / rollback, SEO, sitemap, robots, 404s.
3. **Phase 5 – Enquiries:** public forms with spam protection, Enquiries page, notifications, convert-to-member via `createMember()`.
4. **Phase 6 – Domains:** after a domain is bought; DNS instructions, verification and activation.
5. **Phase 7 – Testing:** two-gym isolation, cross-tenant attempts, enquiry routing, conversion without duplicates, publish/rollback, 320 px–desktop layouts, accessibility, regression of all existing suites.

## 5. Decisions needed
1. **Website addresses:** start with `gym-os-3.amplify.app/s/<gym-name>` now (recommended), with sub-addresses and custom domains once you own a domain.
2. **Online payment on gym websites:** enquiries only in v1 (recommended), Razorpay Route as a later project.
3. **Visitor counter:** a simple private daily count (recommended), or no visitor numbers.
