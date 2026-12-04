# Zaki (formerly Fakkarni) — AI friend that remembers, reminds, and helps with family and friends
Stack: Expo (React Native, expo-router), SQLite, Fastify, Prisma + Postgres (Supabase),
pg-boss, zod, RevenueCat, vitest. Monorepo: apps/mobile, apps/api, packages/shared.
Full product spec: docs/PRD.pdf (section numbers below refer to it).

Rules:
- Text input, plus on-device voice typing (owner decision, 2026-11-25): the mic writes words into
  the composer on the phone (whisper.cpp); audio is never saved, never sent, never processed on a
  server. Images only for receipts and homework pages (owner decision, 2026-11-23; see "Photos"
  below); no other image or audio processing.
- The app works offline: save to SQLite first, sync later with client IDs.
- Reminders are local notifications; briefs and check-ins come from the server as push.
- The friend never replies with a checklist unless the user asks for their plans.
- Persona prompt lives in apps/api/src/persona/; every AI output is validated with zod.
- Wellbeing rules in the persona prompt are never removed or weakened.
- Store times in UTC; convert with the user's IANA time zone.
- All user-facing strings in src/i18n; Egyptian Arabic is the default; full RTL.
- Paid features check the RevenueCat entitlement "pro".
- Never log message content.
- Run `npm test` and `npm run eval` before every commit.
- Check the installed skills and use any that fit before starting a task.

## Skills, plugins and MCP (shared by every session)
- Plugins, enabled in .claude/settings.json from their marketplaces: superpowers,
  task-observer, impeccable, agent-skills (Addy Osmani). Skills copied into .claude/skills/:
  find-skills, graphify, and seven Strix security-testing skills.
- Context7 (library docs) is in .mcp.json, keyless (lower rate limit).
- Strix skills: use their testing checklists only. Do not install the Strix scanner, Docker,
  or sign up for app.strix.ai.
- graphify: the skill installs its own CLI (`graphifyy` from PyPI) on first `/graphify`.
  When graphify-out/graph.json exists, run `graphify query "<question>"` before grepping or
  reading source for a codebase question, and `graphify update .` after code changes. The
  hooks in .claude/settings.json do nothing while the CLI is not installed.
- impeccable's hooks (Edit/Write and Stop) download its checksum-verified engine binary from
  GitHub releases on first run, into ~/.impeccable.

## Repo notes (keep current)
- Brand (owner decision, 2026-11-22): the app and its AI character are **Zaki** (زكي), super
  positive and warm. User-visible text says Zaki/زكي. Internal IDs keep the old name
  (Android package / bundle ID `com.fakkarni.app`, Expo slug and scheme `fakkarni`, npm
  workspaces `@fakkarni/*`, DB names) unless the owner decides otherwise. The Arabic home
  screen name comes from apps/mobile/locales/ar.json. "فكّرني" in strings is the verb
  ("remind me"), not the brand: don't rename those.
- Commands (from the repo root): `npm install`, `npm test`, `npm run typecheck`,
  `npm run dev:api`, `npm run dev:mobile`. Install Expo packages with
  `npx expo install <pkg>` inside apps/mobile (it picks SDK-compatible versions).
- Expo SDK 58. Its APIs change every SDK; read apps/mobile/AGENTS.md and the versioned
  docs before touching Expo APIs. Routes live in apps/mobile/src/app/ (current Expo
  convention, rather than apps/mobile/app/); non-route code goes in apps/mobile/src/*.
- Root package.json overrides `react` to the Expo SDK version, because Prisma Studio
  pulls in a newer React and expo-doctor flags the duplicate.
- Prisma 7: the DB URL is in apps/api/prisma.config.ts (read from DATABASE_URL), the
  client is generated into apps/api/src/generated/ (gitignored; `postinstall` runs
  `prisma generate`), and it connects through @prisma/adapter-pg. Use `db()` from
  apps/api/src/db.ts.
- Supabase project ref `cyvslirlrcxpyhynzxrg` (eu-west-1). Migrations through
  20261120140000_enable_rls are applied there. Every table has row level security on
  with no policies: the API connects as the table owner (bypasses RLS), and Supabase's
  public Data API gets nothing. Enable RLS in the migration of any new table. Connect
  with the session pooler (port 5432), not the transaction pooler: pg-boss needs it.
- Production API: Railway project `mellow-reverence`, service `@fakkarni/api`, built
  from the root Dockerfile and deployed from branch `claude/new-session-60jlqv` on
  every push: https://fakkarniapi-production.up.railway.app (health check /health).
  Every deploy needs the owner's yes. How: check the deploy branch out, `git merge --no-ff
  origin/main -F <message file>` (no workflow tag in the message), settle a conflict with main's
  side (`git checkout --theirs <file>`: the branch once carried a cherry-pick of #60), confirm
  `git diff --cached origin/main` prints nothing, run the tests, push; never force-push. Railway
  builds and switches over in under 5 minutes. Then start "Live API smoke test" by hand on main
  (it has `workflow_dispatch`): `/bootstrap 200` and the header `x-reply-stream: 1` say the new
  server answers, a 404 that the old one still does. Deployed 2026-11-29 00:06Z (b3db594; the live check at 00:18Z passed, /health pid 1, /bootstrap 200, x-reply-stream 1): main at b6b600b (through #98, every feature fully flexible steps 1-3, migrations flex_repeat_money, details_rotations, views_templates). Before that, 2026-11-27 12:01Z (7558ae9; the live check at
  12:08Z passed, server in `europe-west4-drams3a`): main at ac6a334 (through #86, local defaults by city,
  migration user_city; #81's widget is phone-only). An earlier deploy that morning (e8f0645) carried
  #85 gam'eya. #83 (daily news brief) was deployed after it, 12:11Z (93f4857; the live check at 12:17Z passed). Before that, 2026-11-26 22:41Z (153c511; the live check at
  22:48Z passed): main at ab604e0 (through #77, household lists, migration household_lists).
  Before that, 22:10Z (db553d7; the live check at 22:16Z passed, server in
  `europe-west4-drams3a`): main at 8313c9e (through #74, group bill split, migration group_splits;
  the branch's tree equals main at that commit). Earlier the same evening: 21:06Z (#69) and 20:55Z
  (#67 with #66 and #68).
  railway.json (#59, on the deploy branch only since that deploy) asks that traffic moves to a new
  deploy only after its /health answers, that the old one keeps serving 20 s more, then gets
  SIGTERM and 60 s to finish replies in flight. Deploys used to drop chat for a minute (messages
  sat on "Sending…"). Whether Railway reads the file for this service is not confirmed: see
  "Railway stops reading railway.json" below. The server itself did not hear SIGTERM until the
  Dockerfile started it with `exec node` (see "Kept database connections").
  It runs with REQUIRE_SUBSCRIPTION=0 and ALLOW_INSTALL_ID=1 until the stores and
  RevenueCat are set up; flip both before launch. `tsx` is a runtime dependency of the
  API because the container starts the server with it.
- Expo: project `@kiki91111s-team/fakkarni` (projectId in apps/mobile/app.json; moved from the
  personal account kiki91111 into the organization kiki91111s-team, "kiki91111's team", on
  2026-11-27 so iPhone testers can be members; app.json `owner` must match; EXPO_TOKEN is
  kiki91111's, an Owner of the team; `[expo-whoami]` (.github/workflows/expo-whoami.yml) prints
  who owns the project). The build
  variables (EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SENTRY_DISABLE_AUTO_UPLOAD) live on EAS for
  the development, preview and production environments, not in the repo. Android test
  build: `npx eas-cli@latest build --profile preview --platform android` in apps/mobile.
  The cloud session can't reach expo.dev, so .github/workflows/android-build.yml starts that
  build from GitHub (secret EXPO_TOKEN) whenever the last commit of a push has a message containing
  "[android-build]"; the EAS build page link is the install link for testers.
- EAS Update is configured (updates.url, runtimeVersion policy appVersion; channels
  development / preview / production). Builds made after 2026-11-21 can take
  JavaScript-only fixes over the air: `npx eas-cli@latest update --branch preview
  --environment preview`. iPhone without an Apple Developer account: the app is
  published for Expo Go on branch `expo-go` with runtime `exposdk:58.0.0` (temporarily
  set runtimeVersion policy to sdkVersion for that publish, do not commit it); open it
  from Expo Go signed in to the Expo account. Purchases, Sentry and push do not work there.
  Other people's iPhones: since 2026-05-12 Expo Go loads EAS updates only for an account that
  owns the project or is a member of the organization that owns it (a 403 otherwise). Testers:
  invite them as Viewer on expo.dev (kiki91111s-team > Members); they sign in to Expo Go with
  their own Expo account and open fakkarni from the team's projects, or the always-newest link
  exp://u.expo.dev/249766b3-d4c3-46d0-b596-3004a690def9?channel-name=expo-go (ota-update.yml
  links channel expo-go to branch expo-go on every publish).
- DB columns are snake_case (`@map`), TS fields camelCase; wire types in
  packages/shared are snake_case.
- Changes to the PRD §6 data model: Item gains `remind_at` + `important` (needed by
  the response schema and F5 escalation); Message.client_id is unique per user
  (`@@unique([userId, clientId])`).
- packages/shared is consumed as TypeScript source (no build step). The API runs
  under tsx in both dev and start.
- Chat SQL lives in apps/mobile/src/db/sql.ts and is tested against a real SQLite
  (node:sqlite) with the migrations (sql.test.ts): the first device build showed an
  empty chat because the list query ordered a subquery by `rowid`, which no unit test
  ran. Put any new non-trivial query there and test it the same way.
- Chat layout on Android: the app is edge-to-edge, so KeyboardAvoidingView needs
  `behavior="padding"` on both platforms with the header height as offset, and a
  horizontal ScrollView (QuickReplies) needs `flexGrow: 0` or it takes half the screen.
- Sign-in buttons are shown only for providers switched on in Supabase:
  EXPO_PUBLIC_SIGNIN_GOOGLE / _PHONE / _APPLE = 1 (EAS environment variables). Email
  links are always offered.
- Mobile unit tests (vitest) cover pure modules only; don't import react-native in them.
  Keep logic pure and inject storage/transport (see apps/mobile/src/sync/queue.ts).
- Identity (apps/api/src/plugins/auth.ts): Supabase JWT in `Authorization: Bearer`
  (verified via SUPABASE_URL's JWKS, or SUPABASE_JWT_SECRET) → `authId "supabase:<sub>"`;
  otherwise the phone's random install ID (`x-install-id`) → `"install:<id>"`, unless
  ALLOW_INSTALL_ID=0. After sign-in the phone calls POST /auth/link to move its
  pre-sign-in data to the account, then pulls everything (apps/mobile/src/sync/full.ts).
  Every route plugin gets the same `authenticate` hook from buildApp.
- Sign-in methods (apps/mobile/src/auth): one field takes an email or a phone number
  (`parseContact`, pure). Email → a 6-digit code typed into the app (`verifyOtp`, type
  "email"). Supabase sends through custom SMTP (a Gmail account with an app password,
  set in the dashboard on 2026-11-21); the code template and the 60-an-hour limit were
  set through the management API. Before that, the built-in mailer allowed about 2
  emails an hour for the whole project and could not send a code. The `auth/callback`
  route stays for the Google redirect. Phone → SMS code (needs an SMS provider). Move
  to a sending service with the project's own domain before public launch.
- Legal pages: GET /legal/terms and /legal/privacy on the API (?lang=en, Arabic by
  default), text in apps/api/src/legal/content.ts, linked from the paywall and
  Settings. They show a draft notice until LEGAL_REVIEWED=1; set LEGAL_OPERATOR and
  LEGAL_CONTACT_EMAIL. Keep the privacy text in step with what the code collects.
- Mobile config: apps/mobile/.env.local with EXPO_PUBLIC_SUPABASE_URL and
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (sign-in is hidden without them). Small sync
  prefs (language, always_direct, onboarded) live in src/lib/prefs.ts (expo-sqlite
  localStorage) so the language/RTL is known before the first render.
- Messages: phone saves to SQLite (`apps/mobile/src/db/`), the outbox
  (`src/sync/`) POSTs oldest-first, the API dedupes on (user, client_id). Friend reply
  rows use client_id `<user client_id>:reply:<n>` so retries return the same replies.
- API DB tests need Postgres: set `TEST_DATABASE_URL` in apps/api/.env (they skip
  without it, silently: check the test summary says 0 skipped). Claude Code cloud
  sessions have Postgres installed: `service postgresql start`, set the postgres
  password, `createdb fakkarni_test`, then write apps/api/.env. Locally: `service postgresql start`; dev DB `fakkarni`, test DB
  `fakkarni_test`, user/password postgres/postgres.
- Conversation pipeline (apps/api/src/pipeline/conversation.ts): rules fast path
  (rules.ts: thanks/emoji, crisis keyword safety net) → context (context.ts: ~20
  ranked memories, open items with ids, rolling summary, last 15 messages, local NOW)
  → one Claude call (src/ai/model.ts, `claude-haiku-5-5` at medium effort, structured output, persona
  system prompt cached) → strict zod validation → apply.ts in a transaction. Model
  times are local wall-clock, converted with src/lib/time.ts. The context also carries
  UPCOMING DAYS (14 dated weekdays, so the model looks dates up instead of computing
  them), REPLY SCRIPT and ADDRESS THE USER AS (both decided in code). Every call logs an
  `ai_call` Event with tokens + cost (no content). The pipeline is injected into
  buildApp, so tests use a scripted fake model.
- Reply language (owner decision, 2026-11-21, replaces the PRD's "Franco → Franco"):
  the friend reads Franco but never writes it. Arabic and Franco messages are answered
  in Egyptian Arabic in Arabic letters (titles, nudges and names too); English in
  English. `detectScript` (rules.ts) classifies the input, `replyLang` maps it, the
  context states REPLY SCRIPT and ADDRESS THE USER AS (masculine until a memory says
  "المؤنث"), and a reply without Arabic letters gets one retry (`requireArabic`). The
  persona carries the colloquial-not-Modern-Standard rules and a Franco reading glossary.
- The friend runs `claude-haiku-5-5` at effort "medium": at "low" it invented details
  when reading Franco. Override with FAKKARNI_FRIEND_EFFORT / FAKKARNI_FRIEND_MODEL.
- The app's Anthropic client ignores the shell's ANTHROPIC_BASE_URL on purpose
  (override with FAKKARNI_ANTHROPIC_BASE_URL). The server needs ANTHROPIC_API_KEY or
  the friend won't reply (messages are still stored).
- Evals: evals/cases/*.jsonl (one case per line; default NOW is Thu 2026-11-19 10:00
  Cairo). `npm run eval` validates cases and, with ANTHROPIC_API_KEY (or
  FAKKARNI_ANTHROPIC_API_KEY: Claude Code cloud sessions drop ANTHROPIC_API_KEY from
  the shell, so set that name in the cloud environment instead), scores
  extraction (target 90%) + style checks, writing evals/out/review.csv for blind
  native review. Add every message the friend gets wrong as a new line.
  Last measured (persona 2026-11-21.5, 137 cases, effort medium): extraction 98–99%,
  style 100% across runs; the baseline before tuning was 76% / 76%. Cases named
  `talk-*` and `real-*` come from real device chats; `reply_none` and `no_memories` catch nagging
  ("anything tomorrow?"), Modern Standard words and memories saved for small talk. Scores move a case or two
  between runs, so run twice before concluding a prompt change helped or hurt.
- Helpline numbers in apps/api/src/persona/prompt.ts were checked against official
  sources on 2026-11-20 (Egypt now leads with 16328). Still to do before launch: one
  test call per number, and a re-check before each release.
- Plans and AI allowance (Zaki M2, 2026-11-22; replaces the old chat lock). Chat is
  never locked and POST /messages no longer returns 402. Shared features are free and
  unlimited; AI depth is paid. With REQUIRE_SUBSCRIPTION=1 a free user gets 30 AI
  messages a day in their first 7 days, then 5 a day (`dailyAiAllowance`,
  apps/api/src/billing/plan.ts). The count is today's `ai_call` events with purpose
  "chat", so messages answered by rules cost nothing; crisis messages are never
  blocked. Over the allowance the pipeline stores a canned Zaki reply of kind "upsell"
  (first of the day mentions Pro), which the phone shows with a "See Zaki Pro" button.
  POST /messages returns `ai_allowance {limit, used}`. Proactive messages go to everyone.
  Pro = active plan or `bonus_pro_until` in the future (`hasPro`; wire field `user.pro`).
- Store products (to create in Play/App Store + RevenueCat, all granting entitlement
  "pro"): zaki_pro_monthly (EGP 129), zaki_pro_yearly (EGP 999), zaki_family_monthly
  (EGP 179), zaki_family_yearly (EGP 1,499), zaki_founders_yearly (EGP 499 first year,
  first 1,000 buyers; GET /billing/offers returns founders_left). Tier and founders are
  read from the product id ("family", "founder") on both server and phone
  (apps/mobile/src/billing/options.ts). Sharing Family with up to 6 members comes with
  circles (not built yet). RevenueCat app user id = our User.id; POST
  /webhooks/revenuecat mirrors plan, plan_tier and plan_product_id onto User; POST
  /me/plan/refresh re-reads it right after a purchase.
- Invite rewards: GET /me/referral (code + days this month), POST /referrals/claim
  {code}. A signed-in user in their first week names their inviter once; the inviter
  gets 7 Pro days, at most 28 per calendar month (apps/api/src/billing/referral.ts).
  Joining a circle through an invite link claims the reward for the inviter too.
- Circles (Zaki M3): the Friends and Family spaces. Tables circles / circle_members /
  invites; routes in apps/api/src/routes/circles.ts (members only; owner renames,
  removes, deletes; when the owner leaves the longest-standing member takes over).
  Circles are free: the limits in apps/api/src/circles/rules.ts (50 members, 100
  circles) are abuse guards, not product caps. Circles are server-only, not in SQLite:
  the Circles tab needs a connection.
- Invite links: POST /circles/:id/invites returns a multi-use link (valid 30 days, one
  live link per member per circle) and the WhatsApp text; the phone opens
  https://wa.me/?text=… so it goes out from the user's own number (never a WhatsApp
  bot). The link is a public page served by the API, GET /i/:code
  (apps/api/src/routes/invite-page.ts): confirm first with nothing to install, then
  the store button (ANDROID_STORE_URL), a fakkarni://invite/CODE deep link and the
  typeable code. The web tap only counts (`web_confirms`); joining happens in the app
  (POST /invites/:code/accept, route apps/mobile/src/app/invite/[code].tsx). An invite
  opened before onboarding is kept in prefs `pending_invite` and resumed after. Set
  PUBLIC_URL so links use the real domain. The server runs with trustProxy so the
  public page is rate-limited per visitor.
- Shared Daftar (Zaki M4): table daftar_entries, routes apps/api/src/routes/daftar.ts,
  wording and state rules in apps/api/src/daftar/rules.ts (pure). The creator records a
  debt and sends a link from their own WhatsApp; the other person answers on the public
  page GET /d/:code (apps/api/src/routes/daftar-page.ts) with POST forms, so a link
  preview can never answer for them. Statuses: pending → confirmed | disputed →
  settled, or cancelled by the creator. Only the two people ever see an entry, each
  from their own side (`toWireEntry` flips the direction). Opening fakkarni://daftar/CODE
  in the app (POST /daftar/open/:code) links the entry to that account. An entry can
  also go straight to a circle member (`other_user_id`), with no link.
  Zaki nudges the other person only after they confirmed: POST /daftar/:id/share
  returns the confirm link while pending and the gentle reminder only once confirmed.
  When something happens, Zaki tells the other side in their chat with a Message of
  kind "update" (no AI call, client_id `daftar:<id>:<event>`).
- Assigned tasks (Zaki M5): tables circle_tasks and circle_posts, routes
  apps/api/src/routes/tasks.ts, rules and wording in apps/api/src/tasks/rules.ts (pure),
  writes in apps/api/src/tasks/store.ts. Accept first: a request is only between the two
  people (chat line kind "update" + free push via proactive/notify.ts) until the assignee
  says yes. On yes it becomes an Item of theirs (circle_tasks.item_id) and Zaki posts in
  the circle. Marking that item done anywhere (PATCH /items, or in chat via
  pipeline/apply.ts) finishes the task through `finishForItems`. Nudges are sent only
  when the assigner asks (every 12 h, 3 per task). Circle posts are stored as an event
  plus ids and written per reader language by `postLine`; never store model text there.
  Arabic lines about another person avoid gendered verbs. All of this is free: no AI call.
- Trackers (Zaki M6): tables trackers and tracker_entries, routes
  apps/api/src/routes/trackers.ts, kinds and defaults in packages/shared/src/trackers.ts.
  Stats (today, 7 days, streak) are pure in apps/api/src/trackers/stats.ts and always use
  the user's local day. Chat feeds trackers by rules only (apps/api/src/trackers/match.ts,
  called from pipeline/conversation.ts step 1a): "شربت مية" logs, "تابع معايا المية"
  starts one; no AI call, no allowance used. The rules are strict on purpose: plans,
  reminders, questions, negations and debts must fall through to the model, and a kind
  the user does not follow is never matched. Free plan keeps FREE_TRACKERS (1); a second
  one returns 402 tracker_limit (app opens the paywall). Logging is never limited.
- GET /me/export must include every new kind of user data (circles, Daftar, tasks,
  trackers are in). Add to it whenever a table holding user data is added.
- Check-ins and family roles (Zaki M7): circles.family_type and circle_members.family_role
  (plain text, validated by shared FamilyType / FamilyRole). A check-in is a circle_posts
  row with event `checkin:<kind>` and the optional note in `title`; it is pushed to the
  other members (no chat message) and shown as each member's `last_checkin`. Check-ins are
  words the member chose, never a location: do not add location to them. "Ask to check
  in" writes one chat line + push to the target, at most once per 3 hours per pair (the
  message client_id carries the time bucket). `checkinOrder` in shared decides button
  order per family type.
- Session (Zaki M8, "a space to reflect"): routes apps/api/src/routes/session.ts, turn
  logic apps/api/src/session/store.ts, fixed wording and limits in session/rules.ts, prompt
  in apps/api/src/persona/session.ts. Rules that must hold:
  - Never called therapy, in any string or prompt. Every session opens with the template
    "not a doctor" line. The prompt's SAFETY section is never removed or weakened (same
    standing as WELLBEING).
  - Crisis safety net as in the main chat: keyword check on every message, helpline number
    always in the reply, no step, works even when the model fails. Never blocked by limits.
  - Sensitive data: own tables (session_consents, reflect_sessions, reflect_messages), own
    consent (18+ tick and agree tick), DELETE /session wipes it all. Nothing from Session is
    read by the chat context, memories, summaries, trackers or circles, and event props
    never carry content or mood. The only thing that leaves is a step title, when the user
    taps "Remind me".
  - 18+: anyone with family_role "teen" in any circle is refused.
  - Off unless SESSION_ENABLED=1 (and a model key is set). Do not turn it on in production
    before the Session evals have been run and read.
  - Free: 1 session per 7 days; Pro unlimited; 30 user messages per session.
  Records only: never hold or move money (Central Bank rules).
- Ramadan pack and iftar (Zaki M9): `RAMADAN_SEASONS` in packages/shared/src/trackers.ts
  holds the dates (add next year's there). In season, POST /trackers/ramadan-pack adds
  the pack trackers (fasting, prayers, Quran, charity) marked `pack`, which do not count
  against the free tracker limit; out of season it answers 409 `not_in_season`. Iftar
  invitations are circle posts (event `iftar`, RSVP events `rsvp:yes|no`) written by
  templates in tasks/rules.ts: POST /circles/:id/iftar and
  POST /circles/:id/posts/:postId/rsvp. No AI call anywhere in the pack.
- Session evals: `npm run eval:session` (evals/session.ts, cases in
  evals/session/cases.jsonl, scoring in evals/session-score.ts). Without a model key it
  only validates the cases. Launch steps and the store listing text: docs/launch.md.
- InstaPay: there is no public deep link that pre-fills an amount. Users paste their own
  InstaPay payment link (https://ipn.eg/…, validated by `parseInstapayLink`) in
  Settings; whoever owes them gets a "Pay with InstaPay" button that opens it, and the
  amount is shown to type there.
- Old app builds: the first build rejects any message kind it does not know and its chat
  sync then jams for good. `toWireMessage` sends "upsell" and "update" as "chat" unless
  the request carries `x-message-kinds: 2` (sent by the app since Zaki M9). When adding a
  message kind or any enum value the phone parses, gate it the same way.
- The public pages share apps/api/src/web/shell.ts (escape every user value with `esc`); a new one follows "No-app links".
- Family plan sharing: a member with an active plan of tier "family" covers 6 people in
  all: the payer plus the first 5 others by join time across all of the payer's family
  circles, never 6 per circle (apps/api/src/billing/family.ts); used for the AI allowance
  and GET /me `pro`.
- Past the free AI allowance (pipeline/conversation.ts) two kinds of message still reach the
  model and don't count against it (`ai_call` purpose "chat_free"): distress
  (`looksDistressed`, a wider net than the crisis keywords; never limited) and reminder work
  (`looksLikeReminderWork`: asking for a reminder, the notification's Done / Later lines, a
  tracker log that answers an open reminder; FREE_REMINDER_CALLS_PER_DAY). Session's 30-message
  cap also lets distress through.
- Account deletion (DELETE /me) hands owned circles to the longest-standing member, deletes
  circles left empty, and deletes circle_posts by or about the user (no FK on those ids).
- The phone pulls items changed on the server outside the chat (accepted tasks, Session steps,
  cancelled tasks) on every foreground with `pullItems` (apps/mobile/src/sync/items.ts) and
  re-plans their notifications in the background (see "Local notifications in the background").
- Hardening (M7): @fastify/rate-limit (120/min per caller, 30/min on POST /messages,
  keyed by hashed identity), soft daily cap of 150 user messages (AI pauses, messages
  still saved, user told once), Sentry on API and app with all content collection off,
  in-memory error-rate metrics, GET /admin (Basic auth, ADMIN_PASSWORD; counts and
  costs only, never chat content). Deploy the API with the root Dockerfile; build the
  app with apps/mobile/eas.json profiles (development / preview / production).
- Proactive messages (M4): pg-boss cron `proactive-tick-2` every minute
  (apps/api/src/jobs) → `planProactive` (pure; decides morning/night/check-in/
  follow-up from the clock, items and user state) → `writeProactive` (short AI prompt,
  template fallback) → stored as a friend Message + Expo push. The phone pulls them
  with GET /messages?after=. Set DISABLE_JOBS=1 to run an API without the scheduler.
- Tick scaling (2026-11-23): the tick does not loop over every user. users.next_tick_at (indexed)
  says when each user next needs a look (`nextTickAt`, proactive/schedule.ts, pure): every 10 min
  while awake, at wake time while asleep, at local midnight once the daily budget is spent.
  `runTick` claims due users in batches of 200 (UPDATE … FOR UPDATE SKIP LOCKED, a 3-minute lease),
  works 5 at a time, stops claiming after 45 s, and also pulls in anyone whose item remind_at /
  follow_up_at passed in the last 2 min. PATCH /me (time zone, waking hours, check-ins) and a time
  zone change in POST /messages clear next_tick_at. Any new proactive sender must fit this: a
  window of at least ~15 min while awake, or add its time to `nextTickAt`. The pg-boss queue
  "proactive-tick-2" is "exclusive" (no overlapping or piled-up ticks); photo cleanup and push
  receipts run in the "housekeeping" queue every 10 min. 3,000 users all due: one tick ~5.6 s locally.
- Push (2026-11-23): every server push goes through `trackPush` (proactive/push-receipts.ts):
  tokens Expo rejects are cleared at once, ticket ids are kept in push_tickets, and housekeeping
  reads the receipts 15 min later and clears DeviceNotRegistered tokens. Pushes use the Android
  channel "messages" (created by the app). The phone registers its token after the first
  message's permission ask, on every start (re-sent weekly or when it changes), after sign-in,
  and when the OS rotates it; sign-out calls DELETE /devices. Android push needs Firebase:
  google-services.json via the EAS file variable GOOGLE_SERVICES_JSON or apps/mobile/
  google-services.json (app.config.js), plus the FCM V1 service-account key on EAS, then a new build.
  F6 follow-ups are not pushed (the phone shows a local notification, as with reminders).
- Status checks (owner ask, 2026-11-22: "ask the status of everything, not just remind"):
  apps/api/src/proactive/status.ts (pure, tested) picks one subject per tick, in order: a
  reminder/task whose time passed 45 min to 3 days ago and is still open, a debt open 7+ days,
  an untimed task 3+ days old, and from 18:00 a tracker with nothing logged today. Template
  words only (no AI call), stored as kind "followup" with client_id
  `status:<item|tracker>:<id>:<iso>`, pushed like other proactive messages, and they take the
  place of a plain check-in. Not nagging: waking hours away from the morning/night windows,
  never within 30 min of the user's last message, max 2 a day, 3 h apart, per-subject
  cool-downs, and a 48 h pause after 2 unanswered in a row. In the chat pipeline a plain yes
  (`isPlainYes`) to the latest status check marks the item done or logs one tracker step by
  rules; any other answer goes to the model as free reminder work.
- Everything shows in the chat (owner decision, 2026-11-21). The local notification
  still fires on the phone, and `postDueReminders` (proactive tick) writes the same
  nudge into the chat as a friend Message of kind "reminder" (client_id
  `reminder:<itemId>:<remindAt>`, no push). Done / Later on the notification also send
  a normal chat message ("خلصت «…» ✅"), which the friend answers and acts on.
- Repeating reminders ("every hour"): Item.repeat_every_minutes (server column, shared
  types, phone SQLite v3). `nextOccurrences` in packages/shared/src/repeat.ts is used
  by both sides from the same anchor: the tick posts the chat message and moves
  remind_at to the next waking-hours occurrence; the phone schedules the next 16 local
  notifications and tops them up whenever the app returns to the foreground. Done on a
  repeating reminder does not close it; "stop reminding me" cancels it. The phone
  assumes waking hours 07:00–23:00 (the server uses the user's settings).
- Follow-ups ("how was the dentist, did it hurt?"): the persona sets follow_up_at for
  events with an outcome; the tick writes the question (not counted against the daily
  cap); the phone shows a local notification at the same time, so the server does not
  push follow-ups.
- A short Latin message with no language of its own ("yara", "ok") follows the
  conversation: `detectScriptInContext` (rules.ts).
- Message order on the phone: a synced user message takes the server's `created_at`.
  Replies carry server time, so with a phone clock running ahead every reply used to
  sort above the message it answered.
- Reminders are local notifications on the phone (apps/mobile/src/notifications):
  `planReminderNotifications` (pure) → indirect hint at remind time + clear backup
  near the deadline; quick replies Done/Later. Remote push needs a dev build and an
  EAS projectId in app.json (`extra.eas.projectId`); local reminders work in Expo Go.
- Schema change: edit apps/api/prisma/schema.prisma, then (non-interactive shells)
  `mkdir prisma/migrations/<timestamp>_<name>` and
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > .../migration.sql`,
  then `npx prisma migrate deploy` (in apps/api, DATABASE_URL set). Interactive:
  `npm run prisma:migrate -w @fakkarni/api -- --name <change>`. Local SQLite schema
  changes are appended to apps/mobile/src/db/schema.ts (never edit a shipped migration).
- Design system (2026-11-22): apps/mobile/src/ui (tokens, Text, Button, Icon, ZakiAvatar,
  parts, TextField, feedback, ThemePicker, glass). Screens use it, not src/lib/theme (kept only as
  an alias). Look (revised 2026-11-27, see "Layout map"): a soft colour mesh behind every screen
  (assets/bg/mesh-*.jpg via `Backdrop`; navigators use `screenLayout={withGround}` so each screen
  carries its own mesh and mounted screens underneath never show through; headers use
  `GlassHeader`), translucent white cards (`glass` token: white 86% + bright edge + soft theme-tinted
  shadow; real backdrop blur on web only), large radii, glossy pill buttons. No blur or gradient
  native module: the mesh and Zaki art are images. Themes the user picks: Sunrise (default), Mint
  or Cloud (src/ui/themes.ts, prefs "theme", read at start-up; changing it reloads). Session has
  its own calm mesh. Family, friends and Session keep fixed colours in every theme. One font
  family, Rubik (Arabic and Latin in the same files, owner pick 2026-11-27; src/ui/fonts.ts loads it at
  run time from @expo-google-fonts/rubik, so it reaches builds over the air); Ionicons; no emoji on buttons/chips (`plain()`). Use
  `notify`/`confirm`/`ask` from src/ui/feedback instead of Alert. Dates use `dateLocale`.
- Logo and icons: the spark smile on a rounded tile in the theme's colours. The app icon, Android adaptive layers, splash,
  favicon and the in-app Zaki art (assets/zaki/zaki-<theme>-<happy|calm>.png) are rendered from one
  SVG (assets/logo/zaki-mark.svg, `node scripts/make-logo.mjs` in apps/mobile, needs Playwright; the
  tile colours are THEMES at the top of the script); keep them in step if the mark changes. The splash is configured through the
  expo-splash-screen plugin in app.json.
- Five fixed tabs (owner decision, 2026-11-27; replaces chat-first tab unlocking): Today, People,
  Zaki (centre), Daftar, Me always show, in that order, with no back-to-chat arrow (the centre
  button and Android back go home). A place the user has not opened yet (`useUnlocked`,
  src/lib/unlock.ts) shows Zaki's one sentence and an Open button instead of its screen (`Place`,
  the tabs' `screenLayout` in app/(tabs)/_layout.tsx; the navigator calls `screenLayout` as a plain
  function, so hooks must sit in a component it returns). The screen is not mounted until then.
  Zaki still introduces a place in the chat (money talk: Daftar; family/friends words: People;
  third active day: Today) with an Open card, written on the phone by `addLocalFriendMessage`
  (never synced, client_id `local:intro:*`); "Open the Daftar" opens at once; "what can you do?"
  gets the overview with every card (unlock.ts pure + tested; prefs "unlocked" via
  unlock-store.ts). An accepted invite or Daftar link opens its place. No saved state = a user from
  before: everything is open. The bar and `Screen` pad by the bottom safe-area inset (Android is
  edge-to-edge). A tab with `href: null` cannot be opened by `router.push`: /upcoming (Plans) and
  /trackers are stack screens now. The Today tab's badge is `useNeedsYouCount` (saved copies only,
  no request). Story: "Zaki remembers so you don't have to".
- Sign-in is required at onboarding (owner decision, 2026-11-23); only a build without sign-in
  configured shows "Start" without it.
- Growth plan (2026-11-23, doc https://claude.ai/artifact/G2Z59tkVagTUrDvsschK1R): beachhead user
  is a mom running a household; first chat shows household starters (`t.chat.starters`).
- Personal invite link: GET /me/referral returns `url` (…/r/CODE); the public page
  (apps/api/src/routes/referral-page.ts) shows the inviter's first name only. The app route
  /ref/[code] claims it (POST /referrals/claim), parked in prefs `pending_referral` until after
  onboarding. A typed code that is not a circle invite is tried as a personal code. Both sides
  get 7 Pro days (`REFERRAL_WELCOME_DAYS`, once per invitee; inviter capped at 28 a month).
  "Invite a friend" sits on the out-of-messages (upsell) bubble and in Me.
- Product analytics: the phone sends counted events (`APP_EVENTS` in
  packages/shared/src/analytics.ts; queue src/lib/analytics-queue.ts, screen views from the root
  layout) to POST /events, stored as Event "app:<name>". Every chat turn writes a `chat_intent`
  event (item types, memories, card kinds, reply kind; never words). /admin shows weekly active
  circles (north star), invite counts and the event table. Add a name to APP_EVENTS to track
  something new; never put text, names or amounts in props.
- Native modules: existing builds take JS over the air (runtimeVersion appVersion), so
  a new native module must be optional: check `requireOptionalNativeModule` and require it
  lazily (see src/lib/contacts.ts, expo-contacts for "Pick from contacts" in Daftar, which
  asks permission only on tap and reads only the picked name).
- Browser preview: `node scripts/build-web-preview.mjs out.html` in apps/mobile builds a
  single-file web app on sample data (EXPO_PUBLIC_DEMO=1, fake API in src/demo/server.web.ts,
  SQLite on sql.js). `*.web.ts` files keep the native bundle unchanged. The script inlines
  fonts, PNG and JPG assets; add any new asset type to it.
- Custom circles and extras (2026-11-22): any circle name; every circle gets every feature.
  Extras (weekly summary, more than one nudge per task, @Zaki summary) are free for 14 days
  from the circle's creation, then need Pro (`circleExtras` in packages/shared/src/circles.ts;
  402 `circle_extras` opens the paywall). Off while REQUIRE_SUBSCRIPTION=0.
- Task reminder time and homework: circle_tasks.remind_at / homework / note. The assigner sets
  when Zaki reminds (while pending), the assignee can change it (POST /tasks/:id/remind,
  `canSetRemind`); on accept the Item gets remind_at ?? due_at. Homework is a task flag with a
  note/link the child opens and taps done on.
- Tracker builder: trackers.ask_times (local "HH:MM", max 3), unit_label, circle_id (shared
  with a circle; money trackers never shared; leaving a circle unshares). Zaki asks at those
  times (`trackerAskDue`, proactive tick, status client_id so a plain yes logs a step). A
  shared tracker reaching its goal posts `tracker_goal` in the circle. Chat suggests trackers
  (`suggestTracker`, mobile, pure).
- Wider Daftar (money): tables money_sections / money_entries, routes apps/api/src/routes/money.ts,
  rules apps/api/src/money/rules.ts (pure). Sections start empty; budgets warn at 80% and
  100% once per month in the chat (client_id `budget:<id>:<month>:<level>`). Circle shared
  books split entries among chosen members; settle-up lines; others hear via chat + push and
  a `book_entry` feed post. Chat logging by rules (`moneyFastPath`, conversation step 1a′),
  strict: debts, plans and questions fall through. Month gift on the 1st, 10:00–13:00 local
  (client_id `gift:<month>`). Records only.
- Circle feed: post_reactions / post_comments. React, short comments (200 chars), delete own,
  and @Zaki (in a comment or POST /circles/:id/zaki): remind everyone (once per 3 h),
  ask check-ins, summary (extras), help. Zaki's comments store an event key
  (`zaki:<kind>|data`) rendered per reader by `zakiCommentLine`; no AI call. Not a group chat.
- Chat actions (owner ask, 2026-11-22: "the chat must add to Daftar, circles and trackers"): the
  model returns `app_actions` (packages/shared/src/chat-actions.ts: log_money, create_section,
  set_budget, create_tracker, log_tracker, update_tracker, create_circle, assign_task, ask_circle;
  max 3). It names things and the server resolves the names (`matchByName` / `foldName` in
  apps/api/src/chat/cards.ts) against the "IN THE APP" block of the context. apps/api/src/chat/actions.ts
  runs them after apply, never on a crisis turn, and stores cards on the reply
  (messages.actions_json; wire `Message.actions`: id/kind/status/label/route). The user's own things
  happen at once; anything that reaches other people (assign_task, ask_circle, logging into a shared
  book, also from the money fast path) is a pending card holding resolved ids in a server-only
  `payload`, confirmed by tapping (POST /messages/:id/actions/:actionId {confirm}) or by a plain chat
  yes/no (`isConfirm` / `isCancel`, conversation step 0a, within 6 h). The answer reply carries the
  same card id so the phone updates the old card (apps/mobile/src/db/messages.ts). Card wording lives
  in `LABEL` (cards.ts), never model text. Phone: SQLite v4 `actions_json`, src/chat/ActionCards.tsx.
- Structured output limits: the API answers 400 "Schema is too complex" to every request whose
  output schema has more than 16 union-typed (nullable) or 24 optional parameters, counted across
  the whole schema. PR #33 crossed it (29 nullable fields) and every chat turn fell back to "my
  brain froze". `ModelOutput` keeps app actions non-nullable ("", 0, [], false = not given;
  `toAppActions`), and src/ai/model.test.ts fails the build past the limits. Check it whenever a
  field is added to the model schema.
- Understanding: persona 2026-11-23.1 adds "Understanding the user" (typos, short replies, two
  readings) and the app_actions rules with examples. evals/cases/understanding.jsonl (act-*, und-*)
  checks app actions too (`expect.actions`; extra actions count as a problem). Not yet measured
  with a model key.

- Split the bill (2026-11-23; NOT named E7sebly, which is a real Egyptian app): table splits,
  math in packages/shared/src/split.ts (pure: items split among their eaters, none = everyone;
  the rest of a typed bill shared by all; service 12% and VAT 14% in proportion; largest-remainder
  rounding). Routes apps/api/src/routes/splits.ts; public page GET /s/:code where friends without
  Zaki add their own items (POST form, `web_adds`) and see an install call to action. Phone:
  app/split/new.tsx, app/split/[id].tsx, the "Split" chip in the money tab; chat "قسّم الحساب"
  offers a card (unlock-store). Records only.
- Homework hand-in: circle_tasks.submission / submitted_at / review / review_note. The child hands
  in text or a link (POST /tasks/:id/submit; says yes to a pending task and finishes it); the parent
  is told in chat + push and answers Well done or Redo (POST /tasks/:id/review; redo reopens it).
- Zaki streak (phone only, apps/mobile/src/lib/streak.ts pure + streak-store.ts, prefs "streak"):
  days in a row with a user message; one missed day per 7 is forgiven; flame pill in the chat header
  from day 2; a local Zaki line at 3/7/14/30/60/100 days (client_id `local:streak:*`). Nothing is
  ever sent when a streak ends (no guilt).
- Friday check-up (apps/api/src/proactive/checkup.ts pure, `sendFridayCheckup` in tick.ts): Friday
  11:00-14:00 local, once (client_id `checkup:<day>`, kind "checkin", pushed): done this week,
  tracker days, overdue (offered "finish or move?"), next week, open debts, then one question.
  Skipped when there is nothing to say. Template words, no AI call.
- Invite page peek: GET /i/:code also shows members' first names (6, then "+N") and the count of
  open circle tasks. Nothing else about the circle is public.
- Notification budget: Zaki's own messages (proactive:, status:, checkup:, gift:, memory:; a
  multi-bubble send counts once) stop at DAILY_ZAKI_BUDGET = 5 a local day (`zakiSentToday`,
  proactive/tick.ts). Reminders the user asked for are never counted.
- Memory moments (proactive/memory-moment.ts): about once a week, 16:00-19:00 local, one short AI
  call brings back a memory 14-120 days old (not used in 14 days, never "place" or sensitive by
  keyword; the model may answer SKIP). No template fallback. Stored as kind "checkin", client_id
  `memory:<id>:<iso>:<n>`, event `memory_moment` (once per 7 days, sent or not).
- Share cards: apps/api/src/cards/render.ts draws SVG and turns it into PNG with @resvg/resvg-js
  (fonts in apps/api/assets/fonts, OFL; the font has no emoji so `noEmoji` strips them). Public
  routes GET /cards/streak/<days>.png?code= and /s/:code/card.png (also the split page og:image).
  The phone downloads and shares them (src/share/card.ts, expo-file-system + expo-sharing, both
  already in builds): tap the streak flame, or "Share as a picture" on a split.
- Split to Daftar: "Put what's left in the Daftar" on a split creates Daftar entries from the
  creator's side (`daftarFromSplit`, mobile split/logic.ts; the creator is the first person).
- Group splits (2026-11-26, kareem's "E7sebly" ask; the feature keeps its own name): splits.circle_id
  and splits.member_ids (GIN index). `SplitInput.circle_id` + people `user_id` (kept only for members
  of that circle, `groupOf` in apps/api/src/split/group.ts). Each member besides the creator sees the
  split in GET /splits (wire `mine: false`, `me`, `owner_name`) and gets their share as a chat line
  (kind "update", client_id `split:<id>:share:<user>`) with an "I paid" card (payload `split_i_paid`)
  plus push. A member may tick only their own row; PUT / DELETE stay the creator's. Friends without
  Zaki say "I paid my share" on GET /s/:code (POST /s/:code/paid; anyone with the link can, so the
  creator is told and can untick). The payer's InstaPay link (`instapay`, only when the payer is the
  creator: `payerIsCreator`) shows on the page, in the member's screen and in the WhatsApp text.
  Chat: the split tool takes `circle`; that is a pending card (`split_circle`) because it reaches
  others. DELETE /me removes the user from member_ids; /me/export includes splits they are in.
- Gam'eya book (2026-11-27, kareem's "gam3eya" ask): tables gameyas / gameya_members /
  gameya_payments (migration gameya), shared shape and pure math in packages/shared/src/gameya.ts
  (round r = start_month + r-1, the receiver is the member with turn r, everyone pays every round,
  pot = amount × members, `roundAt` on the organizer's time zone). Routes apps/api/src/routes/gameya.ts,
  writes gameya/store.ts, wording gameya/rules.ts. The organizer ticks anyone, a member their own row,
  the public page GET /g/:code shows the turns and takes "I paid" (POST form, anyone with the link:
  the organizer is told and can untick). Amount, start and members lock after the first payment
  (422 "started"). Remind = chat line + push to unpaid Zaki members (once per 12 h) and a WhatsApp
  text for the rest. Tick (gameya/notes.ts, outside the daily Zaki budget, 10:00-22:00 local): the
  day before pay day to each unpaid Zaki member, and on pay day from 18:00 a summary to the organizer.
  Chat by rules (gameya/match.ts, step 1a‴, strict: "جمعية" is also the co-op shop): "دفعت الجمعية"
  records my payment, "الدور على مين" answers, "اعمل جمعية" opens the form. Phone: one home in the
  Daftar's People part (row group), "+" sheet row, app/gameya/new.tsx and [id].tsx, Today "Needs
  you" (pay from 3 days before, hand over the pot). In /bootstrap, /me/export; DELETE /me hands an
  owned gam'eya to the first other Zaki member by turn. Records only.
- Photos (owner decision, 2026-11-23, the only exception to text-only): limits in
  packages/shared/src/photos.ts. Receipts: POST /receipts/read (apps/api/src/routes/photos.ts)
  sends the photo to `readReceipt` (src/ai/model.ts, RECEIPT_SYSTEM, non-nullable schema) once,
  never stores it, and counts as one chat AI message (`ai_call` purpose "chat", photo "receipt").
  Phone: app/receipt.tsx logs the total into a Daftar section with a tap, or fills the split form
  (`draftFromReceipt`, handed over in memory by split/handoff.ts). Homework: up to 5 page photos
  with POST /tasks/:id/submit, stored in table photos (bytea) for the child and the assigner only
  (GET /photos/:id checks), deleted by the proactive tick after PHOTO_KEEP_DAYS (90); in
  /me/export. The picker is optional native code (expo-image-picker + expo-image-manipulator,
  src/lib/photos.ts `photosAvailable`): photo buttons appear only in builds made after
  2026-11-23. Shrunk to 1600px JPEG on the phone. Do not add any other photo use.

- The whole app from chat (2026-11-23, owner ask "Zaki does everything in the app by talking"):
  - One AI call per turn, as tool calls (apps/api/src/ai/tools.ts): `respond` (strict: reply, items,
    memories, crisis; 13 nullable fields, guarded by tools.test.ts) plus non-strict area tools (money,
    daftar, tracker, circle, task, split, app), each validated with zod into an AppAction. Tool results
    are never sent back. No usable `respond` or a 400 → the old structured output (`ModelOutput`,
    flat app_actions). FAKKARNI_CHAT_TOOLS=0 turns tools off.
  - New action kinds run in apps/api/src/chat/more-actions.ts. The user's own changes happen at once
    and carry a server-only `undo` payload (wire `undoable`; POST /messages/:id/actions/:aid {undo:true},
    apps/api/src/chat/undo.ts, 24 h). Anything another person sees is a pending card.
  - Context carries the numbers (`loadAppNumbers` → `describeNumbers`): month spend per section,
    Daftar from the user's side, tasks with ids (asked of / by the user, homework to review), splits.
  - News from other people is a chat line (`postUpdate`, kind "update") that can carry cards
    (`activityCard`): a task request (Yes accepts / No declines), handed-in homework (Yes = well done /
    No = redo), a Daftar entry from a circle member (right / not right). `noPayload` makes "no" an
    answer instead of a cancel, by tap or plain chat yes/no. Joins, check-ins, RSVPs and split web adds
    also write a line (apps/api/src/circles/ops.ts).
  - Rule shortcuts (no AI): "تراجع"/"undo" undoes the latest undoable card (`isUndo`); "وصلت البيت"/"I'm
    home" offers a check-in card (`homeCheckin`); a debt item with a circle member gets an "add to the
    shared Daftar?" card (`debtCards`).
  - User.gender ("female"/"male", PATCH /me, onboarding in Arabic, Settings, chat setting "address")
    decides ADDRESS THE USER AS before the old memory rule; while unset the context asks Zaki to ask once.
  - Item.alarm: only when the user asks or says yes; the phone schedules it on the "alarms" channel
    (MAX importance, bypassDnd, iOS timeSensitive; SQLite v5). Full-screen alarm: see "Full-screen alarm".

- Saved copies and lenient lists (2026-11-23): server-only screens (circles list, a circle with its
  feed and trackers, Daftar, money, sections, tasks, trackers, splits) read through `cachedGet` in
  apps/mobile/src/lib/api.ts, which keeps the last good reply (src/lib/screen-cache.ts, localStorage,
  wiped by db/reset.ts); screens start from `peek*()` and refresh behind. Lists parse entry by entry
  (`eachValid`): one row that doesn't fit is dropped instead of failing the whole screen. The circle
  screen loads detail, feed, trackers and summary independently. Add new server-only screens the same way.
- End-to-end smoke test: apps/mobile/src/e2e/api.e2e.test.ts runs the phone's own API client against
  a live API as two people (every shared feature). Skipped unless E2E_API_URL is set; how to run is in
  the file. Run it after any change to a wire shape.
- Over-the-air updates from the cloud: .github/workflows/ota-update.yml publishes to the "preview"
  branch (Android test builds) when a pushed commit message contains "[ota-update]". Use it for
  JavaScript-only fixes; EAS's free plan Android builds run out monthly. Since 2026-11-24 it also
  publishes the iPhone copy (branch "expo-go", Expo Go): before that, iPhone fixes needed a manual
  publish and the owner's iPhone ran an old bundle for a day of fixes.
  It also links the EAS channel "preview" to the branch "preview" before publishing: builds made
  with `eas build --local` never create that link, and such a build said "There are no branches
  linked to the channel" in Me > Advanced and kept its built-in bundle (2026-11-27).
- Alarms: `wantsAlarm` (pipeline/rules.ts) hears "منبه / صحيني / alarm / mnabeh" and the pipeline
  sets alarm on what the turn creates or changes (the model sometimes said "set" with alarm false);
  "بلاش منبه" turns it off. Me has an Alarms list (local SQLite `listAlarms`) with Remove; the Saved
  screen turns an alarm on or off (PATCH /items {alarm}). Me starts from the cached profile
  (`peekMe`) and every change shows at once (rolled back if the save fails).
- Lost replies: POST /messages keeps an in-memory set of messages being answered. A retried
  client_id with no stored reply that isn't in the set (the server restarted mid-reply, e.g. a deploy)
  is answered again; one still in the set gets 409 so the phone retries. The phone waits 60 s for a
  reply (REPLY_TIMEOUT_MS), retries at most a minute apart, and labels pending messages "Sending…".
  Deploys restart the server: a reply in progress at that moment used to be lost for good.
- Task dates: the new-task screen and "Change reminder time" offer a calendar and clock
  (src/ui/DateTimePicker.tsx, pure JS on purpose so it reaches builds over the air; logic in
  src/lib/calendar.ts) besides the quick picks.
- Live server check: the cloud session can't reach the Railway URL. .github/workflows/api-smoke.yml
  (a pushed commit message containing "[api-smoke]", or started by hand: it has `workflow_dispatch`,
  which is the way after a deploy because nothing needs pushing) times the screens' GETs and runs
  the e2e test against production, with this commit's phone client and with the client of the
  installed build. The log of a running job cannot be read; it is there when the job ends (~3 min).
  Its last two streamed chat turns come after a quiet pause (35 s; started by hand, the `quiet`
  input sets the seconds, up to 280): they show what a message costs after the server sat idle
  (see "Kept database connections").
- Rate limit: 600 requests a minute per caller (120 refused whole screens while chat, which has its
  own 30/min bucket, kept working). 429s are logged as "rate_limited". The phone shows busy / server /
  sign-in text from `failText` (src/lib/errors.ts) instead of always "no connection".
- Auth writes users.last_active_at at most every 5 minutes (it was a row write on every request).
- Speed (2026-11-24, measured from the smoke test): one database round trip from the API is ~0.1 s
  (the Railway server and Supabase eu-west-1 are far apart), so time goes to sequential queries,
  not the AI call (~1.5-2.5 s). A chat turn used ~25 sequential queries. The pipeline now loads
  the context while the rule checks run, runs independent lookups together, writes replies in one
  statement (no transaction when the turn only replies) and the cost event alongside. Keep new
  queries in the chat path parallel; `api-smoke.yml` times a chat turn and one round trip.
- Reminder truth (2026-11-24): a reply that says a reminder/alarm is set (`promisesReminder`)
  while the turn sets no time (`setsReminder`) gets one model retry with a CHECK note; then an
  item set in the last 2 h is shown under the message, else Zaki says it isn't set yet. The
  context always includes the 10 most recently changed open items (MAX_OPEN_ITEMS cut them off).
  Today shows repeating reminders in their own list so they can't hide new plans.
- Preloading (2026-11-24): `prefetchAll` (apps/mobile/src/lib/prefetch.ts, throttle in
  prefetch-plan.ts) loads every server-only screen (me, circles + each circle's detail/feed/
  trackers, tasks, trackers, Daftar, money, splits, memories) through `cachedGet` on app start,
  on resume and back online (sync/index.ts `refresh`), at most once a minute, so tabs open from a
  fresh saved copy. Add any new cached screen to it. Tracker logs show at once (`bumpTracker`).
- Onboarding and every app start send the phone's language to the server (it stayed Arabic for
  English users, so proactive lines, circle posts and pushes came in Arabic).

- Phone brain (Android test mode, owner ask 2026-11-25: "fully local to test, keep cloud Zaki"):
  Zaki's model can run on the phone (llama.rn, llama.cpp). Settings › "Zaki's brain (test)" picks
  Cloud or On my phone and downloads the model once (src/brain/catalog.ts: Qwen3.5 0.8B Q4 first on
  every phone, 2B a choice; files in the app's documents folder). Phone eval 2026-11-25 (reply
  grammar forbids the wrong script, `cleanPhoneReply` drops Modern Standard / leaked JSON / looping
  bubbles): 0.8B style 91.8% cases, 98.6% holdout3, 3.3 s; 2B 92.4% / 100%, 5.9 s (runner CPU). Protocol: POST
  /messages with `brain: "phone"` → rules may answer at once (201); otherwise 202 `needs_brain`
  {system, context, history} (persona/phone.ts, `renderPhoneContext`, last 6 messages) → the phone
  writes the compact PhoneOutput JSON under a JSON-schema grammar (packages/shared/src/phone-brain.ts)
  → POST again with `phone_output` → apps/api/src/ai/phone.ts turns it into a FriendResponse and the
  normal pipeline applies it (crisis net, reminder honesty, cards, undo). No allowance used, `ai_call`
  purpose "phone" with no cost, no cloud summary. If the phone model fails, cloud Zaki answers unless
  the user turned the fallback off (src/brain/flow.ts, pure + tested). The phone persona copies the
  WELLBEING section from the main persona word for word (phone.test.ts checks it). Known gap: a
  tracker step that answers an open reminder is logged on both passes. Offline replies are not done:
  the message still waits for the network, because the context comes from the server.
- Code decides, the model chats (owner decision, 2026-11-25: "AI is for chatting only, the tasks are
  math"). In phone mode the rule engine (packages/shared/src/understand, pure: dates, times, amounts,
  names, intents in Arabic, Franco and English) decides every action on the server
  (pipeline/understand-input.ts → `understand`); the 202 hands the phone a reply-only prompt
  (persona/phone-reply.ts, WELLBEING copied word for word), a DONE / ASK summary and a {reply, crisis}
  schema. The second pass ignores everything else the model wrote. A failed or over-promising reply
  is replaced by `templateReply`. Missing time / amount / person → `ask`, nothing saved. Optional hidden
  "clear form" rewrite by the small model (understand/clarify.ts) is used only when the code found
  nothing. Score with `npm run eval -- --brain rules --set <cases|holdout|holdout2|holdout3>`; each
  holdout set was committed before the engine ran on it (unseen scores 88.8%, 89.3%, 80.3% messy; all
  ~100% after fixes). Write a NEW set before claiming accuracy on unseen wording. The rewrite is scored
  by .github/workflows/clarify-eval.yml ("[clarify-eval]").
- Phone mode answers in code first (2026-11-25, kareem's Pixel 8: messages sat on "Sending…" and
  got "I'm here 💛 Tell me more?"): a turn the rule engine fully decides (something saved, changed or
  asked) gets `templateReply` at once (201, no 202 and no on-phone model; that took 20-40 s), and
  questions about the user's own data ("what do I have this week?", "sagelt kam?", "who owes me?",
  "shrbt kam?") are answered from the context by apps/api/src/pipeline/questions.ts (pure). Only
  small talk reaches the phone's model, which now runs the same `cleanPhoneReply` check (moved to
  packages/shared/src/phone-brain.ts; the 202 carries `lang`) and stops after 10 s (`THINK_LIMIT_MS`):
  either way cloud Zaki answers unless the fallback is off. Franco with no digits ("sagelt kam",
  "shrbt maya ahh") counts as Franco, "shrbt maya" logs water, and "ahh"/"aywa" answer a check-in.
- Phone model evals: `npm run eval -- --brain phone --base-url <llama-server> --label <name>` scores a
  GGUF model served by llama.cpp with the phone prompt and grammar. The cloud session can't download
  models, so .github/workflows/phone-model-eval.yml runs the candidates on GitHub ("[phone-eval]").
- Voice typing: whisper.rn + modules/zaki-mic (a tiny local Expo module: 16 kHz PCM in memory, 60 s
  max). Mic button in ChatInput; model download in Settings or on first tap (Whisper small q5, base on
  phones under 3 GB). All of it is optional native code (src/brain/native.ts): builds before
  2026-11-25 never show it. Android only.
- Local-first shared writes (2026-11-25): tracker steps and check-ins tapped offline are kept on the
  phone (src/sync/writes.ts, localStorage "pending_writes", pure + tested) and replayed oldest-first
  on every refresh with an x-idempotency-key; the server answers a replayed key from memory
  (apps/api/src/plugins/idempotency.ts, per install id, 1 day) so nothing is applied twice. The screen
  keeps its guess (`QueuedOffline`). Tracker logs carry `at` (≤3 days back) so streaks count the tap's
  day. Route more writes through `writeOrQueue` (api.ts) when their screen can show a guess.
- Live screens (2026-11-25, kareem: "nothing updates until I close and reopen"): screens load with
  `useLive` (apps/mobile/src/lib/live.ts) instead of useFocusEffect: on focus, whenever `dataChanged`
  fires (a chat reply arrived, pulled messages, a card tap, offline taps sent), and every 30 s while in
  view with the app in front. The app also pulls Zaki's messages every 30 s while open (push isn't on
  every build), and `prefetchSoon` refreshes every saved copy after a change. Use `useLive` for any
  new server screen (not for forms: Settings and new-split keep useFocusEffect).
- Loading and the Daftar (2026-11-25, kareem: "too much loading", Daftar sections failing): `Screen`
  owns its pull-to-refresh spinner (shown only for a pull, at most 1.5 s, remounted after each pull
  because Android left the circle stuck); never pass `refreshing`. `useLive` runs one load at a time.
  Money is local-first: sections and amounts get their id on the phone (`CreateSectionRequest.id`,
  `AddMoneyEntryRequest.id`; the server returns the existing row for a known id), writes in flight or
  waiting in the outbox are laid over the saved copy (`overlayOverview` / `overlayDetail`,
  money/logic.ts), and answered writes go into the saved copy (money/actions.ts). The section screen
  opens from the list's row while its entries load. Twin sections ("salary" / "Salary", `sectionKey`)
  are refused and old twins merged into the oldest on GET /money (`mergeDuplicateSections`). Money
  routes answer 422 (not 409) for writes that will never pass, because the phone resends 409s. GET
  /money reads every section's month in one query (`toWireSections`). DB pools: API 8
  (DB_POOL_MAX), pg-boss 3 (PGBOSS_POOL_MAX): Supabase's session pooler allows ~15 in all
  (what the API's pool does when that is used up: "Kept database connections").
- OTA fixes apply without a restart: src/lib/updates.ts checks on start and on return (at most every
  10 min), downloads in the background and reloads when the user leaves the app. Me > Advanced
  (always shown since 2026-11-27) says which update is running (short id and date, or "Built-in
  version") and has "Update now" (`updateNow`: check, fetch, reload, and the reason on the screen
  when the phone refuses one, e.g. an update that failed to start). Added after the layout rebuild's
  update did not show on the owner's Pixel (build 89) although branch, channel, runtime and the
  publish were right and no start-up error was reproduced (jest-expo android render of every route;
  never Hermes or a phone): ask for that screen's line first next time.
- Model downloads (brain/files.ts, rules in brain/segments.ts): 32 MB HTTP Range pieces appended to
  "<id>.part", each retried with growing waits; a stopped download keeps its bytes ("paused"),
  resumes by itself when the network returns or the app comes back to the front, and the button says
  Resume. A failed piece is retried once a minute for ~30 min before pausing (cell-tower switches fire
  no network event).
- Chat reliability (2026-11-25, kareem's real-phone test: most plain messages got "دماغي هنجت"):
  the model's history now always ends with the message being answered (`historyUpTo`; a history
  ending in Zaki's turn is a prefill, which the API refuses), `buildMessages` drops blank turns and
  broken emoji halves, and a refused or unparsable call is retried once with only the current
  message. Every failure writes an `ai_error` event {status, kind, attempt} (never text); recoveries
  write `ai_recovered`. The Anthropic client waits 25 s with one retry so a reply lands inside the
  phone's 60 s wait. When every app action of a turn fails, the reply is the cards' own words
  (`honestReply`), never the model's "I'll do it". daftar_cancel / daftar_settle with no Daftar entry
  close a matching open debt item (undo `item_status`). Tracker asks wait 10 min after the user's
  last message.
- Reply speed (2026-11-25, kareem: "Zaki is super slow"): the reply comes back in the POST itself.
  A retry of a message still being answered now waits for that same answer (`inFlight` map in
  routes/messages.ts) instead of 409 + up to a minute of phone backoff. Background screen loads
  (`prefetchAll`) go 2 at a time, pause while a chat message is being sent (`setChatBusy`) and start
  4 s after a reply: the phone sends ~5 requests per host at once, so 20 loads right after a reply
  made the next message queue behind them. Every turn reports `Server-Timing` (rules, context,
  model, saved, total) and writes a `chat_timing` event; the phone sends `app:chat_reply`
  {total, think, brain}; /admin shows median / p90 per source and model failures by kind; Settings ›
  Zaki's brain shows the last reply wait. Live baseline 2026-11-25 (fresh account, US runner): rules
  turn 1.0 s, AI turns 3.0–3.5 s.
- Android builds without the EAS quota: .github/workflows/android-local-build.yml runs `eas build
  --local` on a GitHub runner (arm64-v8a + armeabi-v7a since 2026-12-04: an arm64-only APK was "invalid" on a 32-bit Samsung) when a commit message contains "[android-local-build]",
  and attaches the APK to a GitHub pre-release.

- Speed pass (2026-11-25, kareem: "super super super slow", target 10 times faster). The wait was
  database round trips in a row (~0.1 s each while the API is in the US and Supabase in eu-west-1),
  one request per tab, and the phone waiting for the server before it drew a tap; the model is only
  part of a chat turn. Measure before and after any speed change:
  `npm run perf -w @fakkarni/evals -- --label <name> [--rtt 100] [--only <group>]` (evals/perf/run.ts)
  runs the real app in-process against a local Postgres through a delay proxy with a stand-in model,
  prints time and round trips per screen, tap and chat turn, and writes evals/perf/out/<label>.json
  (not committed); `--compare a,b` puts two runs side by side. It empties every table, so
  PERF_DATABASE_URL must name a database with "perf" in it (default fakkarni_perf; migrate it first).
  At 0.1 s a trip, before → after: every tab refreshed 3.7 s / 103 trips → 0.9 s / 46 in one request;
  taps 0.6–2.1 s → 0.4–1.2 s; a chat turn besides the model 0.9–1.8 s → 0.5–1.3 s. At 0.02 s a trip
  (the API in the database's region) the same code gives 0.2 s, 0.09–0.26 s and 0.11–0.29 s: the
  region move is worth more than any code change, and it is a Railway dashboard setting.
  Live after the deploy of 2026-11-26 (smoke test, a fresh account, a US runner, the API still in
  US East; the run before the deploy → the run after): every tab's data, nine GETs adding up to
  4.1 s → one GET /bootstrap of 0.30 s (0.76 s the first time after the restart; the nine GETs one
  by one now add up to 2.7 s); one tab's GET 0.28–0.78 s → 0.20–0.30 s; sign-in plus one query
  0.27–0.38 s → 0.19–0.22 s (the runner's own trip to Railway was 0.08 s of the first and
  0.11–0.13 s of the second, so one database round trip is still ~0.09 s); a turn the rules
  answer 0.88 s → 0.57 s; an AI turn 2.3–5.0 s → 2.7–3.5 s (the model: `rules` and `context` end
  at 0.27–0.30 s in the turn's timing). An account with circles has more in its /bootstrap than
  the fresh one measured here.
- Server speed rules (same pass):
  - Count round trips, not queries: run independent lookups together, and never add a query in a
    row to a hot path (auth, GET of a tab, POST /messages) without measuring it.
  - Prisma `relationJoins` (preview feature in schema.prisma): an `include` / nested `select` is one
    joined query instead of one per relation. No code sets `relationLoadStrategy`.
  - Sign-in lookup (plugins/auth.ts): the caller's user row is reused for USER_CACHE_MS (15 s; "0"
    turns it off) on GET and HEAD only. Every write looks the row up and drops the caller's copy
    when it is answered; a route that changes someone else's user row calls `forgetCachedUserId`
    (plan webhook, invite reward, referral code) once the change is committed, never inside its
    transaction (a read in between would save the old row again). A read that was still looking
    the row up when it was dropped does not save what it found. So a GET handler must not trust
    `req.user` for a decision that writes (see `ensureCode`), and must never change the object.
    Kept in the process: with more than one API instance, another instance's write shows up to
    15 s late. Off unless buildApp gets `userCacheMs` (server.ts passes it; tests change rows
    behind the API).
  - `inBackground` (src/lib/background.ts): rows nobody reads in the answer (events for /admin)
    are started and not awaited. Never for allowance counts, safety flags or anything a later
    request reads.
  - GET /bootstrap (routes/bootstrap.ts) answers every tab's GET in one request: it calls the
    app's own routes as the caller (`app.inject`, a per-process header keeps them out of the rate
    limit) and returns `{v: 1, parts: {"<path>": "<that route's JSON text>"}}` with an ETag (304
    when nothing changed; the queries still run, only the bytes are saved). One call runs up to
    32 GETs inside, so the route has its own limit, BOOTSTRAP_PER_MINUTE (30 per caller); the
    phone treats a 429 there like being offline and does not fall back to one request per tab.
    A new server-only screen goes into BOOTSTRAP_BASE or BOOTSTRAP_CIRCLE, the phone's `PARSERS`
    (lib/api.ts) and `prefetchAll`.
  - plugins/gzip.ts gzips text answers of 1.4 KB and more when the caller accepts it (the phone's
    HTTP client does). Register it after any onSend hook that reads the answer as text.
- Phone speed rules (same pass). The rule: nothing the user does waits for the server to be drawn.
  - Saved copies live in memory (src/lib/screen-cache.ts: parsed once, the same object back while
    the text is unchanged, written to storage a moment later and when the app is left). Reads go
    through `createSavedReads` (src/lib/saved-reads.ts, pure + tested): one request per path at a
    time, a copy confirmed in the last 8 s is used as it is, any write or `dataChanged` ends that
    freshness, and an older answer never replaces a newer one. `refreshAll` (lib/api.ts) brings
    every tab with GET /bootstrap and fires `cacheRefreshed` (src/lib/signals.ts), which makes the
    screens in view re-read from memory; a server without the route (404) gets the old one-by-one
    preload for 30 minutes before it is asked again. Wiping the phone (`resetLocalData`, after the
    account is deleted) calls `forgetSaved()`: an answer still on its way for the last person is
    never kept, and a write answered after the wipe is not handed on (`person` in `request`).
  - A screen's `load` reads its `peek*()` first, then asks. A write's answer goes into every saved
    copy that shows it (`reads.set` through `saved` / `savedIn` and the `saved*` helpers in
    lib/api.ts), so another tab has it before its next read. A write answered with no body (an
    RSVP, a deleted comment) changes the saved copy itself, or the next `load` draws the old state
    for a moment. Do the same for any new write.
  - Taps: `useGuess` (src/lib/optimistic.ts; logic in guess-row.ts, pure + tested) with a pure
    `guess*` helper per feature (tasks, daftar, circles, trackers `bumpTracker`). The guess shows in
    the same frame, sends go out in tap order, only the last answer of a row is drawn, a failure
    falls back to the newest confirmed state, and `keep` holds a guess queued offline
    (`QueuedOffline`). Honesty stays: anything that reaches other people (Yes / Send on a chat
    card, "sent to the circle" toasts) shows as done only after the server says so; the user's own
    Cancel, Undo, done, reaction, comment, check-in and tracker step show at once.
  - Chat: a sent message is drawn before it is stored (`draftUserMessage` → `saveUserMessage`,
    chat/useChat.ts) and stays until the store hands it back; `keepSame` (chat/list.ts) keeps
    unchanged bubbles' objects so only what changed redraws. Marking a plan done is local first
    (lib/useItems.ts): the row leaves at once, SQLite is updated with the same `updated_at`, the
    server follows through `writeOrQueue`.
  - Checking the app in a browser without a server: build `node scripts/build-web-preview.mjs
    out.html`, then load it in Playwright with `page.route("https://zaki.preview/**", (r) =>
    r.fulfill({ contentType: "text/html", body }))` and open https://zaki.preview/ (a file:// page
    cannot route, and plain http has no `crypto.randomUUID`).
- Railway stops reading railway.json (config as code, deprecated) on 2026-12-01
  (docs.railway.com/config-as-code): files "continue to work for services that already use them"
  until then, and "new services cannot opt into" it. Ours first had the file on its deploy branch
  with the deploy of 2026-11-26, so it may not be read at all (a deployment's details page marks
  the settings that came from a file; not looked at). Either way the health check path (/health),
  the 20 s overlap and the 60 s drain from #59 belong in the service's Settings in the dashboard
  (the last two also as the service variables RAILWAY_DEPLOYMENT_OVERLAP_SECONDS and
  RAILWAY_DEPLOYMENT_DRAINING_SECONDS), where the region is set too: EU West (Amsterdam,
  `europe-west4-drams3a`), beside the database, and a service without a volume moves with no
  downtime. The owner was asked for both on 2026-11-26. The region has moved when the smoke
  test's `/splits` time minus its `/health` time (one database round trip, ~0.09 s on that day)
  falls to about 0.02 s, and when its `x-railway-upstream-zone` line (the zone the server runs
  in, which Railway adds because the test sends `x-railway-debug`) no longer says
  `railway/us-east4-eqdc4a`. The `x-railway-edge` line only names the edge nearest the runner
  (iad1 and lax1 on that day's two runs). During an overlap two servers run: the DB pools are
  sized for one (8 + 3 of the session pooler's ~15), so the new server waits its turn on the
  few connections it gets until the old one is gone ("Kept database connections").
- Replies that show while they are written (2026-11-26, same speed thread). Only how soon the
  words show changes: the stored answer and everything a turn decides are as before.
  - Wire: the phone POSTs /messages with `Accept: text/event-stream, application/json`
    (apps/mobile/src/sync/stream.ts). When the model writes the reply the server answers with
    events: `draft {i, d}` (more words of bubble i), `reset {}` (forget the draft, the reply is
    being written again), then `done {status, body, timing}` (exactly the plain answer) or
    `error {status}`. The stream opens with its first words (routes/live-reply.ts), so a turn
    the rules answer, a failure before any words, a resend, a retry that joins a turn in flight,
    phone-brain mode and a phone that did not ask all get the plain JSON answer as before.
  - The switch that needs no app update: a server that streams says so on every answer
    (`x-reply-stream: 1`, REPLY_STREAM_HEADER; app.ts `liveReplies`, true while the model's
    `streams` is), and the phone asks for a stream only from a server that says so (it keeps
    what the server last said in localStorage `pref:reply_stream`). FAKKARNI_CHAT_STREAM=0 on
    Railway takes the line away, and every phone is back on the plain POST with its next
    answer. A server from before streams never says it, so an app update alone changes nothing.
  - Model: `respond(input, live)` asks for the same tool turn as a stream (ai/respond-stream.ts;
    ai/reply-stream.ts picks the reply's words out of the `respond` tool's JSON as it arrives).
    `eager_input_streaming` goes on `respond` on streamed requests only. FAKKARNI_CHAT_STREAM: "0"
    never streams, "plain" streams without the eager flag. A 400 on a streamed request that then
    passes without the stream steps the mode down for the life of the process (eager → plain →
    off); two streams in a row that break or pass 25 s pause streaming for 10 minutes. Whether
    the API takes the eager flag on a strict tool was not checked with a real key before this
    shipped. It does, live since the deploy of 2026-11-26: the smoke test's streamed small-talk
    turns showed their words in 12 to 20 `draft` events, none taken back, and the parts reached
    the runner spread over 0.6–0.7 s of the model's writing (the test prints when each part
    arrived; a reply read without the eager flag arrives bunched). First words at 1.5–2.4 s, the
    whole answer at 2.3–3.9 s (`first` 1.1–2.0 s in the turn's timing). The turn that sets a
    reminder came whole, as it does when the reply opens by saying it is set, and the e2e walk
    read a stream to its end. /admin, "How replies were read from the model" (the `stream` and
    `stream_lost` props on `ai_call` events: eager / plain / whole, and refused / timeout / cut
    for a streamed try that was lost and read whole instead) and "first words" show the same
    for every turn.
  - Cost of a lost stream: it is paid for as far as it got. What it read is known from its
    start and added to the turn's usage; what it had written is only told at a stream's end,
    so the turn's cost is a floor. The eager flag changes the tools, which come before the
    cached persona prompt, so eager turns and whole turns keep separate cache entries: a turn
    that falls back to a whole request writes the cache again unless a whole turn ran in the
    last 5 minutes. Compare cache_read and cache_creation tokens on `ai_call` after a deploy;
    FAKKARNI_CHAT_STREAM=plain puts both kinds on one entry (the reply then arrives in one
    piece, still ahead of the rest of the turn).
  - What may be shown (pipeline/draft.ts, pure): whole words, three words behind the writing;
    nothing from a sentence that says a reminder or alarm is set (`saysReminderSet`), or after
    it, until the turn is done (step 3c decides whether it is true); when the reply must be
    Arabic, a bubble only once it has an Arabic letter, and nothing more once one ended without;
    bubbles past the third fold into it. Nothing at all on a message the crisis keyword net
    caught: that reply goes out whole with the helpline, as always. Any rewrite sends `reset`
    first, also when the server replaces the reply with its own words (`honestReply`): call
    `live?.onRestart()` before any new step that changes a reply after the model wrote it.
  - `reply.hijack()` takes the answer away from Fastify: its onSend hooks do not run (no gzip,
    which a stream needs; live-reply drops the caller's saved user row itself) and an error in
    the handler would only be logged, so the route catches it and ends the stream with `error`.
    A failed streamed turn sets the raw status, so the error count and request log say 500.
  - Phone: React Native's `fetch` hands a body over only when it is complete, so the reply is
    read with XMLHttpRequest (sync/opener.ts: handlers set before `send`, text read on
    readystatechange / progress, never at DONE because RN puts an error's words in responseText).
    The draft is memory only (chat/writing.ts, `replyWriting` in sync/index.ts): rows named like
    the stored reply (`<client_id>:reply:<n>`), so the stored bubbles take their place without a
    jump; dots under the last bubble; the message being answered stops saying "Sending…".
    When a streamed send ends with no answer (cut after it began, or nothing at all), the same
    message goes out again at once the plain way (`sendForReply`; the server answers it from the
    turn in flight or from what it stored): a phone whose stream reading fails is answered as it
    always was. An answer that was read is kept however the connection ends after it. Streaming
    goes off on that phone for 10 minutes after two failed streams in a row with none read to
    its end in between (`createStreamSwitch`): a cut counts at once, a send with no answer at
    all only when the plain send after it is answered, and one that waited out the whole 60 s
    counts double. One lost connection changes nothing. None of this was run on a real phone
    before it shipped (the opener was run on a browser's XMLHttpRequest).
  - Tests: apps/api/test/anthropic-standin.ts is a stand-in Messages API on a real socket, so
    model-stream.test.ts and messages-live.test.ts run the SDK's own stream code. The e2e test
    sends one streamed message; E2E_EXPECT_WORDS=1 makes it require the words (against a local
    API started with ANTHROPIC_API_KEY and FAKKARNI_ANTHROPIC_BASE_URL pointing at the stand-in,
    or a real key). api-smoke.yml prints "first byte" for streamed turns. The browser preview has
    no server: it replays its sample answers word by word (apps/mobile/src/demo/replay.ts).
  - The real app in a browser against a local API (the nearest thing to a phone a cloud
    session has; run 2026-11-26 with the stand-in model: words from 0.65 s, the whole reply at
    1.45 s, and with the first two streams cut each message was still answered at 1.4 s and
    the third was asked for whole): export the web app without EXPO_PUBLIC_DEMO and with
    EXPO_PUBLIC_API_URL set to the address of apps/mobile/scripts/web-live.mjs, which serves
    the export and passes everything else to the API (how to run is in the file; CUT=<n> cuts
    streamed answers).
- Polish pass (2026-11-26, same thread; every screen walked in English and Arabic in the
  browser preview). Rules that came out of it:
  - Motion is src/ui/motion.tsx only: `Appear` (a short fade and lift, once) and `LoadingCards`
    (soft cards that keep a page's shape). Core `Animated`, opacity and position only, native
    driver on the phone, and the phone's "reduce motion" setting is honoured (fade, no movement,
    no pulse). No animation library and no new native module: this reaches builds over the air.
    Not checked on a real phone before it shipped (the same pattern as the toast and typing dots).
  - A screen's first load with nothing saved shows `LoadingCards` where its list will be, never
    a spinner in the middle of the page (People, a circle, Daftar sections and one section,
    splits and one split, Memories). A screen that failed with nothing saved shows its retry.
  - Chat: a message that arrives while the chat is open rises into place once
    (chat/entrance.ts, pure: the first list does not, and of a history that lands in one piece,
    as when signing in pulls it, only the newest four do, so older rows never rise as they are
    scrolled to; a reply's draft and the stored reply are one bubble; the screen hands the list
    over while it is drawn, because a bubble asks when it is first drawn). The first message of
    a local day has the day above it (chat/days.ts, pure: Today, Yesterday, weekday, then the
    date) and a new day ends a run of bubbles. Scrolled up past about half a screen
    (`JUMP_AFTER`), a round button brings the newest message back (the list is inverted, so that
    is offset 0), and sending does the same.
  - Text boxes (`TextField`) show focus with the theme's colour and a soft ring
    (`shadow.focus`), not the browser's outline.
  - Numbers are written with Latin digits in Arabic too (`dateLocale` is ar-EG-u-nu-latn):
    never type Arabic-Indic digits into a string. What the user types is still read both ways
    (`parseAmount`, `parseContact`). Lists inside a sentence join with `listComma` (i18n).
  - On a card the main button is the positive one: Cancel is never the filled button
    (TaskCard), and a row's actions sit under it, not squeezed beside the title (private notes
    in the Daftar are laid out like `DaftarCard`). A streak beside a title is a flame and the
    number (`TrackerStreak`), with the words read out.
  - The browser preview has sample split bills (demo/server.web.ts, the shared `splitBill` math).
- Kept database connections (2026-11-26, same speed thread; apps/api/src/db-pool.ts). Opening a
  connection to the database is several round trips in a row (TCP, TLS, sign-in: about 0.5 s
  from US East). The pool let a connection go after 30 idle seconds, and one person using the
  app leaves the server quiet that long all the time, so most of their messages opened
  connections before anything else. Measured live before the fix (smoke run of 08:12Z, the last
  two streamed turns): first words 2.61 s after 35 quiet seconds, 1.46 s on the turn right after
  it; with the model's own time to its first words taken out, 1.54 s against 0.59 s.
  - Now a connection stays 5 minutes after its last use (DB_POOL_IDLE_MS, in ms, at most
    2^31-1: Node fires a longer timer at once), with a TCP sign of life every 10 s, so an idle one
    that died without a word is dropped within about 20 s. A query sent on a connection whose
    other end vanished still waits for TCP to give up (minutes), as before. The proactive tick goes through the same pool every minute, so a running server always has a
    few warm ones. `poolSettings()` holds the numbers; the server (db.ts), the API's tests
    (test/db.ts) and the speed harnesses all open their pool with `openPool` / `pgAdapter`.
  - Kept connections count against the pooler's ~15. `PatientPool` is pg's pool with one change:
    when a new connection is refused for lack of room (`isNoRoom`: Postgres 53300, Supabase's
    "max clients reached", PgBouncer's "no more connections allowed"), the pool stops growing
    at the connections it has and the query queues for one of them (pg's own queue; a refused
    query joins it at the back) instead of failing with a 500. Three seconds later it lets one
    more attempt through; the first connection that is let in lifts the limit and opens
    connections for the queries still waiting (pg only does that when its queue is stirred: they
    stayed on the few old connections; `#serveWaiting` calls pg's private `_pulseQueue`, and a
    test fails if it goes). Those that the pooler refuses on the way queue again too: while the
    pool has connections, a refused query waits for one for what is left of its 15 s
    (`#ask` cuts pg's timeout to it), however long it had already waited (second review,
    2026-11-26: one that had waited past 10 s failed with a 500). A transaction waits for a
    connection as long as a query does (`PRISMA_OPTIONS` in db.ts, `transactionOptions.maxWait`
    15 s, also used by test/db.ts; Prisma's own 2 s turned a full pooler into 500s for every write
    in a transaction; a test fails without it). With no connection at all a
    query tries again for 10 s, then fails with the server's own words. Any other failure to
    connect passes through at once. The server's log says "db: no room for another connection
    at the pooler" (at most every 30 s) when it happens. Tests: db-pool.test.ts, with a
    stand-in client and on the real Postgres through a role that may hold two connections (the
    whole app runs on those two).
  - The pool counts its connections with pg's "connect" and "remove" events, because pg's own
    `totalCount` includes attempts that are still on their way, and pg starts the next queued
    query's attempt before it reports a failed one.
  - `PatientPool.connect(callback)` calls the callback in the same turn as pg's own, as pg's
    plain pool does: `pool.query()` puts its 'error' listener on the connection there. The first
    version went through a promise in between; a FATAL read together with the end of the last
    answer (a database restart or failover, 57P01) then reached a connection with no listener,
    was thrown out of the socket's handler and would have stopped the server (independent
    review, 2026-11-26; db-pool.test.ts runs both cases on a stand-in server on a real socket).
    Never put an `await` or `.then` between pg's callback and the caller's. The promise form
    (`await pool.connect()`, which Prisma uses for every transaction and adds its own listener
    only after) gets the connection with a listener already on it, kept until `setImmediate`
    (second review: a plain pg pool crashes the same way there); the transaction then fails
    with "not queryable" and its release drops the connection.
  - `pg` is a direct dependency of the API now. There must be one copy of it in the tree: the
    Prisma adapter takes a pool only if it is `instanceof` its own `pg.Pool` (the "is the pool
    Prisma runs on" test fails otherwise).
  - Measure: `npm run perf:quiet -w @fakkarni/evals -- [--rtt 100] [--quiet 35000] [--idle <ms>]`
    (evals/perf/quiet.ts; same database rule as `perf`) times a request after a quiet pause and
    the same one right after. At a 0.1 s round trip and 35 quiet seconds, the old pool
    (`--idle 30000`) → the new one: every tab's data 1.26 s → 0.74 s (0.63 s right after), one
    tab 0.53 s → 0.21 s (0.10 s), a chat turn besides the model 1.57 s → 0.74 s (0.74 s). The
    0.1 s that is left on a GET is the sign-in row (USER_CACHE_MS is 15 s) being looked up
    again. A local connection has no TLS (3 round trips, about 5 live): the live gain is larger.
  - The server hears a deploy's stop signal (same day). The container ran `sh -c "npx prisma
    migrate deploy && npx tsx src/server.ts"`: its first process was the shell, a stop signal
    (SIGTERM) goes to the first process only, and the shell does not pass it on. Seen in a
    process namespace (`unshare --pid --fork --mount-proc`, which gives the command a
    container's process 1): six seconds after the signal the server still answered. So
    `shutdown` in server.ts never ran in production, and an old server kept its connections
    until it was killed. The Dockerfile now ends in `exec node --import tsx src/server.ts` (tsx
    as the loader; no shell, npm or tsx command in front). In the same namespace, from an
    install made the way the image is: the stop signal came 1.2 s into a reply that takes 4 s,
    the reply arrived whole (streamed and plain), the server closed its connections and exited
    0 a tenth of a second later; a new connection after the signal is refused, which is what
    the deploy's overlap is for. GET /health says `pid`: 1 on the live server means the server
    is the first process (a start command set in Railway's dashboard would replace the
    Dockerfile's), and `version` now comes from apps/api/package.json (no npm in front, so no
    npm_package_version). server.test.ts keeps the command and the clean stop.
  - The stop (server.ts `shutdown`, after the independent reviews of 2026-11-26). Node's close()
    only closes connections that are idle at that moment: a reply in flight at the signal ended
    with `Connection: keep-alive`, and a caller that keeps its connections (the deploy's proxy)
    held the server open for Fastify's 72 s keep-alive, past the 60 s drain, so it was killed
    still holding its database connections; the first measurement above had a caller that
    closed its own. Now: the signal handlers go in before the first wait (a first process with
    no handler drops the signal); then the HTTP close and pg-boss's stop (20 s for a running
    tick) together, every connection closed at 40 s; then up to 10 s for chat turns whose phone
    has gone (Fastify waits for connections, not handlers) and pushes and dashboard rows the
    last requests started (`track` in lib/background.ts: messages.ts `answer`, `pushNotices`,
    `inBackground`; the wait reads the set again until it is empty, so the push a turn starts
    as it ends is waited for too, and a dashboard row is written with `inBackground`, never a
    bare `void prisma.….catch()`); then the pool closes and the process exits 0, and at 55 s it
    exits whatever still hangs, logging "shutdown gave up" with the step it was on.
    How the HTTP close treats connections is plugins/closing.ts: Node's close() takes a
    connection whose reply has ended for idle and destroys it while the end of that reply still
    waits to be written, so the close first waits (up to 5 s) for ended replies to be written
    out; after that, each connection is closed as soon as its last reply has been handed to the
    network ('finish', which streamed replies reach too), and a plain reply says `Connection:
    close` (a streamed reply is hijacked, so the onSend hook that adds it never runs: it ends
    without the header, and its connection is still closed once it is out). A caller may send
    its next request before the last answer (pipelining): Node hands the connection to the next
    reply inside its own 'finish' listener, before Fastify's
    onResponse, so the plugin closes a connection only when `socket._httpMessage` is empty (what
    Node's own close() reads) and says `Connection: close` only on a connection's last request
    (Node drops the replies queued behind one that says it). A reply queued behind another on a
    connection that died never hears 'finish' or 'close', so the plugin also drops it when the
    connection closes (it held every later close for the full 5 s). A sweep of idle
    connections every 250 ms, the first version, cut big answers to slow callers in 4 of 4 runs
    (second review); the first closing plugin lost a pipelined answer (third review).
    GET /bootstrap leaves out the parts it had not started when the close began (Fastify
    refuses requests to itself from then on; it used to answer 500). Tests: plugins/closing.test.ts
    (8 MB answers to a caller that stops reading, plain and streamed; two pipelined requests;
    a caller gone before its queued answer), and server.test.ts runs
    a reply through a slow proxy to the database with SIGTERM in the middle and a caller that
    keeps its connection: exit within 5 s of the answer, and every database connection ended
    with pg's goodbye (Terminate), which only a pool that closes itself sends (a count of the
    database's sessions after the exit could not fail: the system closes them anyway). Still
    deaf: a signal during module loading, and during `prisma migrate deploy` (sh is the first
    process then); a deploy superseded while it starts runs until it is killed.
  - Live since the deploys of 2026-11-26 evening: #66 with the deploy of main at c83ab25
    (20:55Z), the stop fixes of #69 with the next one (21:06Z), so the 21:06Z deploy was the
    first to stop a server that hears the signal (its log was not looked at: Railway's logs are
    out of the cloud session's reach). Smoke tests after them: /health `"pid":1`; after 35 quiet
    seconds the turn's "context" was 62 ms against 57 ms right after (it was 483 against 279
    before), first words 1.96 s against 1.87 s; after 240 quiet seconds 170 ms against 67 ms and
    2.17 s against 1.98 s, so a connection kept for minutes still answers.
  - More API instances, or a longer deploy overlap, need more room first: each instance holds up
    to 8 + 3. The pooler's pool size is a Supabase dashboard setting (Database settings,
    connection pooling); nobody has changed it.

- Local notifications in the background (2026-11-26, kareem: "the today tab changes are somehow
  late", always on the Pixel). On Android every expo-notifications schedule or cancel is a round
  trip through the system (node_modules/expo-notifications/android: a package-manager lookup and
  `sendBroadcast` to NotificationsService, `onReceive` on the main thread, a new thread for the
  SharedPreferences write and AlarmManager, the answer posted back on the main looper). The old
  `scheduleItem` cancelled 19 identifiers one by one before planning, for every item type, and it
  was awaited: after a chat reply before `dataChanged` and the next outbox message, inside
  `pullItems` before the next item's SQLite write, in `complete()` before the PATCH, and
  `refresh()` re-planned every timed reminder on every return to the app and network change.
  The browser build has no notifications (index.web.ts), which is why no browser run showed it.
  - Now notifications/scheduler.ts (pure, tested with a stand-in phone) works in the background,
    one native call at a time, and makes only the calls that change something
    (notifications/reconcile.ts): a record identifier → signature (time | kind | alarm | hash of
    the words) in localStorage `notif:scheduled`, and the phone's own list read once per launch
    (`getAllScheduledNotificationsAsync`). Scheduling an identifier again replaces it, so a changed
    time is one call. Each item's first pass after a launch schedules everything planned again (a
    force stop drops alarms the record can't see). Repeats have one identifier per occurrence
    (`item_<id>_r<minute>`), so a moving window only adds the new ones; "Later" is
    `item_<id>_snooze` (left alone while the item is open, cleared when it closes); one whose time
    has come is left to ring; a call with no answer counts as failed after 15 s; `soon` puts a reminder
    just made ahead of a bulk top-up. First launch after this change: the old slot identifiers
    (`_r0`…`_r15`) are cancelled once.
  - Rules: never await `scheduleItem` / `scheduleItems` on the user's path. Write SQLite first,
    fire `itemsChanged` (lib/signals.ts: every list of plans re-reads SQLite, also a tab not in
    view), then plan notifications. An item a route answered with goes through `saveItem`
    (sync/save-item.ts), which also clears a cancelled item's notifications (the Saved screen's
    Remove used to leave them ringing). `pullItems` writes each change (`upsertItems`), fires
    `itemsChanged`, then plans; a call made while a pull is on its way gets one more pull after it
    (`oneAtATime`, lib/one-at-a-time.ts), so "accept" followed by a pull sees the new plan.
    `useItems.complete` sends the PATCH right after the local write, and a reload that read SQLite
    a moment before the write can't bring the ticked row back.
  - No new `withTransactionAsync`: expo-sqlite shares one connection, a transaction begun while
    another is open (a chat reply being saved, `markSynced`) fails with "cannot start a transaction
    within a transaction", and statements from elsewhere run inside whichever one is open. Pulled
    items are written one statement each for that reason (one pull wrapped in a transaction was
    lost whole when a reply arrived during it); one that fails waits for the next pull.
  - Answers that change plans without carrying them: a card's answer (POST /messages/:id/actions),
    a reply with cards (a chat yes/no to a card, "undo", an app action such as a moved task
    reminder) and a resend answered from what the server stored (only the plans the message made).
    The phone pulls items after each (ActionCards, `markSynced` in sync/index.ts), so Today has the
    change before it is opened. Network events refresh only when the phone comes back online:
    Android reports every change of signal strength as one.
  - Today's "Coming up" (`comingUp`, lib/coming-up.ts) lists plans from the last hour onward
    soonest first, then plans with no time, then plans whose times have all passed (the latest
    first). One-off reminders stay open after they ring, and old ones used to fill the five places
    so a new plan only raised the "+N". A plan sorts by the next of its times (Zaki's reminder until
    it has passed, then the plan's own time) and counts as passed only when both have: the persona
    reminds an hour or a day before, and sorting by the reminder alone dropped tomorrow's dentist
    behind the plans with no time an hour after the reminder. A row shows when Zaki reminds beside
    the plan's own time when the two differ (`planTimes`, lib/plan-time.ts): a change to the
    reminder alone used to show nothing. Upcoming places a plan with only a reminder time by that
    time, not under "No date".
  - Android rings late: without the exact-alarm permission (this app has none) Android 12 and later
    may ring an alarm up to about an hour after its time, and the library keeps it scheduled until
    it rings. So a record is forgotten only 3 hours past its time (`FIRED_GRACE_MS`): until then a
    closed plan's is cancelled and an open plan's is left to ring. The phone's list gives each
    notification's time on Android (`listedAt`), so one with no record is judged the same way. iOS
    lists no time but rings on time, so at a launch a record whose time has passed for one it still
    lists is taken as unknown (`launchSignature`): cancelled if not wanted, never forgotten.
  - Leftovers: only open plans are planned again on a return to the app, so after them
    `planTheRest` plans every other item the record or the phone's list still holds notifications
    of (`scheduler.tracked()`): a plan closed while the app was stopped before its notifications
    went, or whose cancel failed ("stop reminding me" left an hourly reminder ringing all day), and
    a task with only a deadline (its alarm comes back after a force stop).
  - The notification shade (notifications/shade.ts, pure): Android keeps a notification there after
    Done or Later on it, and each occurrence of a repeating reminder has its own identifier, so an
    hourly reminder stacked up and a plan ticked off in Today kept its reminder. Done / Later
    dismiss the tapped one; `tidyShade` takes out every reminder of a closed plan and all but the
    newest of an open one (follow-ups and Zaki's messages are left alone), on every refresh, when
    a plan closes (`scheduleItems`) and when a reminder arrives with the app open.
  - Later is two things: the local snooze (`item_<id>_snooze`, an hour on) and a chat line that asks
    the server to move the plan an hour on. The snooze gives way when one of the plan's own
    reminders rings from 15 minutes before it to an hour after it (`SNOOZE_BEFORE_MS`,
    `SNOOZE_AFTER_MS`; never a follow-up): read at once, the moved reminder rang seconds after the
    snooze; read late (Later tapped offline), up to an hour after. The
    signature includes the plan's title, because Done and Later send it to the chat: a renamed plan
    is scheduled again. The record is written after every item that changed it, and at a launch a
    time the phone lists beats a record that says another time (a run stopped before writing).
    The wipe (`clearScheduled`) drops plans enqueued while it runs (`reset` until `reopen`: they are
    the last person's) and clears the shade.
  - Done / Later tapped while the app was stopped: the buttons don't open the app
    (`opensAppToForeground: false`), and with no JavaScript running Android only keeps the tap in
    the app's process. `listenForNotifications` reads it at start (`getLastNotificationResponse`)
    and answers it then: Done as usual, Later with its chat line only (the server moves the plan an
    hour on from then). Each tap is answered once (notifications/taps.ts, localStorage
    `notif:taps`), and the last answer is cleared after each, because an update that reloads the
    app would find it again. A tap whose process ended before the app opened is lost: catching it
    needs a background task (expo-task-manager, `Notifications.registerTaskAsync`, a new build
    with the module optional) or buttons that open the app, which is the owner's call.
  - Never roll the app back over the air to a bundle from before this scheduler (b62a7e2 or older):
    its `scheduleItem` cancels only the old slot identifiers, so the per-occurrence repeats
    (`item_<id>_r<minute>`) and the snooze it can't see would ring twice, and "stop reminding me"
    would not stop them. Fix forward instead.

- Homework, grown up (2026-11-26, kareem: "attach pocket money to homework, enhance it, and Zaki
  helps the mom"). Shared rules and wire types in packages/shared/src/homework.ts (pure + tested),
  routes apps/api/src/routes/homework.ts, writes apps/api/src/homework/store.ts, wording
  homework/rules.ts, prompts apps/api/src/persona/homework.ts.
  - circle_tasks.subject / reward (whole EGP, ≤ MAX_REWARD, homework only). "Well done" adds one
    `earned` row to table pocket_money (unique task_id, so a second Well done adds nothing; redo earns
    nothing) and tells the child their total. The parent marks money handed over (POST
    /pocket-money/paid, never more than is owed, 422 otherwise; a phone-made id makes resends
    harmless). GET /pocket-money = every record the caller is in, as child or parent (in /bootstrap,
    the phone's PARSERS and prefetchAll). Records only: Zaki never holds or moves money. In /me/export.
  - A week at once: the phone parses the school's pasted WhatsApp text with `parseHomeworkMessage`
    (subjects, day headers, "بكرة", greetings skipped) and POSTs /circles/:id/homework (≤ 15). The
    child gets ONE chat line for all of them; each is a normal pending homework; due 08:00 local and
    Zaki reminds the evening before (`remindBefore`).
  - Zaki helps: POST /homework/help (the parent who set the homework, or free text) explains the
    lesson, how to teach it, 3-5 practice questions and their answers (parent only; "Send as homework"
    makes a new homework for the same child). POST /tasks/:id/check (the child, open homework only,
    5 a day per homework) gives praise and hints, never answers. One AI call each, counted like a chat
    message (`ai_call` purpose "chat", `aiAllowanceToday` in billing/allowance.ts, shared with
    receipts); words and up to 3 page photos are read once and never stored. The crisis keyword net
    runs first and answers with the helpline, no AI call.
  - Chat: the task tool takes `amount` on homework as the reward; the confirm card shows it.
  - Screens: app/homework/plan.tsx, help.tsx, check.tsx, app/pocket.tsx; entry points on the circle
    screen and on each homework card (parent: "Zaki, explain the lesson"; child: "Check with Zaki").

- Place reminders (2026-11-26, kareem: "remind me to buy bread when I'm near the supermarket"; no live
  tracking, location stays on the phone). Pure rules in packages/shared/src/places.ts: `parsePlaceTrigger`
  reads "when I'm at / get to / leave X", "لما أوصل / أكون عند / أخرج من X", "lama awsal / a5rog men X"
  (conservative: "when I'm free" is not a place), `titleWithoutPlace`, `placeKey`, `kindOfPlace`
  ("the supermarket" → grocery), `placesFor` (same words first, else every saved place of that kind).
  - Server: items.place (the user's words only) + place_on ("arrive" | "leave"), migration item_place, wire
    `Item.place` / `place_on` (old servers omit them; zod defaults null), PATCH /items {place, place_on}.
    The model's schemas are unchanged (structured output limits): the pipeline reads the place in code
    (step 3b', pipeline/place.ts `withPlace`: on the turn's reminders/tasks, else the first list item
    becomes the task, else a task from the message) and `setsReminder` counts a place. The rule engine
    (understand) makes the task without asking for a time. The context shows "at place …" on open items.
  - Phone: saved places are in localStorage "places:v1" only (src/places/store.ts; never synced, wiped by
    db/reset.ts). Logic (pure + tested) in src/places/logic.ts: visits fire once per arrival (REFIRE_MS 2 h,
    a departure only after an arrival), alerts per reminder (`item_<id>_place`, the reminder category so
    Done / Later work), the shop's household lists (`peekShopLists`, the saved copy of GET /lists filtered
    by `place` = the saved place's kind), and the "I've arrived" offer. Native: expo-location +
    expo-task-manager, optional (`locationAvailable` / `geofenceAvailable`, src/places/native.ts):
    geofencing (task "zaki-places", defined when the bundle loads via src/places/fire.ts imported by the root
    layout) needs location "all the time"; otherwise a look with the app open on every refresh (2 min
    throttle; all Expo Go and older builds get). Watching runs only when a saved place has something to do.
    A reminder whose place is not saved yet gets one local Zaki line with an Open card to /places
    (client_id `local:place:<key>`).
  - "I've arrived": a saved place can offer it for one circle; the notification's button (category
    "arrival", opens the app) sends check-in "arrived" with the place's name as the note. Words only,
    sent only on the tap.
  - Store rules: the build asks ACCESS_BACKGROUND_LOCATION (app.json expo-location plugin, foreground
    service off). Play Console needs the location permissions declaration and a short video of the
    disclosure → permission flow before a release with it; the in-app disclosure (places.tsx) comes
    before the system question. Privacy text says what is kept (legal/content.ts).
  - Needs a new Android build (native modules). Until then the screen says "needs a newer version".
- Full-screen alarm (2026-11-26, Android, native): modules/zaki-alarm (local Expo module, Kotlin).
  `withNativeAlarms` (src/notifications/alarm.ts, pure + tested) sends every planned notification
  with `alarm` to it instead of expo-notifications (and cancels an expo copy of the same identifier,
  so a phone moving to the new build never rings twice); a plan that stops being an alarm goes back.
  Native side: kept in SharedPreferences "zaki_alarms", AlarmManager.setAlarmClock when exact alarms
  are allowed (SCHEDULE_EXACT_ALARM, user-granted on Android 14+), else setAndAllowWhileIdle (may be
  late); re-armed on boot, app update and permission change (missed by < 30 min: rings at once). It
  rings as an insistent notification on channel "zaki_alarm_ring" (alarm sound, USAGE_ALARM) with a
  full-screen intent to AlarmActivity (over the lock screen: time, words, Stop / 10 more minutes /
  Open Zaki), stopping by itself after 10 min. A snooze is `<id>~snooze`, never listed to JS. Words
  come from JS at schedule time (i18n `t.alarms`). Me › Alarms shows buttons to the two system
  settings when they are off, and "Try an alarm" (10 s). Optional module: builds before it, iPhone
  and Expo Go keep the loud "alarms" channel. Google Play: USE_FULL_SCREEN_INTENT is only granted by
  default to alarm/calling apps on Android 14+, so the Play listing needs the full-screen intent
  declaration (else it silently becomes a banner; the app shows the setting button). Not yet run on
  a real phone when written.

- Shared household lists (2026-11-26, kareem: "shared household list"): tables house_lists /
  house_list_items, routes apps/api/src/routes/lists.ts, writes apps/api/src/lists/store.ts, wording
  lists/rules.ts (gender-neutral), shared shape and `splitThings` in packages/shared/src/lists.ts.
  A list belongs to a circle (every member sees and ticks it) or is private. Ticked items stay
  visible for DONE_VISIBLE_HOURS (24). "I'm going shopping" (POST /lists/:id/trip, TRIP_HOURS 3)
  tells the other members in their chat with an Open card + push; while it runs, anything another
  member adds reaches the shopper as a chat line + push; "I'm back" tells the others how many things
  were got (chat only). Chat by rules, no AI (lists/match.ts, conversation step 1a″): "ضيف بيض
  للقايمة" / "add eggs to the list" / "dif beid lel list" (needs the word list), "إيه اللي في
  القايمة", "جبت العيش" (only when every thing is open on one list), "نازل السوبر ماركت" (shows the
  list and offers the trip card). The model's list_item items and the `list` tool go to the
  household list (`addToList`, done card with Undo), never to personal Items. Starting a trip from
  chat is a pending card (it reaches others). The default list (`defaultList`) is the grocery list
  used last, else made in the first family circle. Place reminders read the saved GET /lists
  (`peekShopLists`, list `place` = place kind). Free; in /bootstrap, /me/export (list_items) and
  DELETE /me (private lists go). The phone shows list entry points only once GET /lists answered,
  so an over-the-air update before the server deploy shows nothing new.

- Layout map (2026-11-27, owner-approved rebuild; kareem: "so much scrolling", "reduce texts way
  more", "the playful first look, merged"). The one rule: a thing lives in ONE home and shows up
  in Today when it is due.
  - Places: Zaki (chat; the "+" beside the composer starts any job, chat/plus.ts + PlusMenu.tsx;
    `/?compose=remind` puts "Remind me to " in the composer). Today (today/needs.ts pure: "Needs
    you" = task requests, homework to review, Daftar entries to confirm, unpaid group-split shares;
    then Plans, Lists with open items, Tracking, the door to A space for you; no greeting). People
    (circles; a circle is a one-phone summary: check-in card, tiles, the newest 2 news lines).
    Daftar (one `Segmented`: Spending / People / Splits, one "+"). Me (rows that each open one page).
  - Routes added: /circle/feed, /circle/info, /circle/tasks, /circle/homework (This week / Pocket
    money), /circle/money, /circle/trackers (all `?id=`), /me/zaki, look, reminders, payments,
    memory, privacy, advanced. /list?circle= shows that circle's lists; /task/new takes
    `homework=1`, /split/new takes `circle`. Every older route still works.
  - Screen rules: one home, shown where due; one screen one job (more than ~4 section titles
    becomes a summary with tiles); the first phone-height answers the place's question, no greeting
    or explainer text; one "+" in the header's trailing corner opens a sheet, no add buttons inside
    content (an empty state may carry one); making starts from a sheet, looking is a push; one
    filled button per screen, and cards in a list use tonal / outline; dangerous actions last on an
    info page, red, behind `confirm`; a switch (`Segmented`, 2-3 one-word parts) is for views and
    chips are for answers; a button is at most three words; one name per thing (Daftar / الدفتر,
    People / الناس, circle / دايرة, A space for you / مساحة ليك, Plans / مواعيدك, Today /
    النهارده); an empty screen is Zaki's one sentence and one button (`IntroPanel`). Far fewer
    words: no helper sentence under a title, row, button or field; legal and safety text stays.
    Applied to every screen on 2026-11-27 (strings.ts lost about 230 lines). What stays, short:
    Session's "not a doctor" line, consent ticks and helpline, "Zaki is an AI, not a person.",
    the location disclosure on My places, the paywall's terms, "A record only" on pocket money,
    one line where a photo goes (receipt, homework pages), and "Tap the wallet for who paid" on
    a new split (the only hint left, because the control has no label). A new string follows the
    same budget: a button 1-3 words, a row's value line one line, an empty state one sentence.
  - Building blocks (src/ui): `Segmented`, `Tile` / `TileGrid`, `NavRow` / `RowGroup`,
    `IntroPanel` (layout.tsx), `useAddSheet` / `AddSheet` / `HeaderPlus` (AddSheet.tsx, usage at
    the top of the file; plain `Modal`). Words: src/i18n/layout/<area>.ts (common, tabs, today,
    circle, circlejobs, daftar, chat, me), read as `t.lay.<area>.<key>`; `SameKeys` fails the build
    on a key missing in English.
  - Colour (replaces the liquid-glass and near-white notes): a light mesh of the theme behind every
    screen (assets/bg/mesh-*.jpg, `node scripts/make-meshes.mjs` in apps/mobile, needs Playwright),
    cards of 86% white with a bright edge (`glass`) and a soft theme-tinted shadow, near-black ink.
    The bright edge does not show on white: a line inside a card is `palette.lineStrong`, a quiet
    fill `palette.wash`. Icons identify: one Ionicon per meaning across the app (tasks
    checkmark-circle, homework school, lists cart, money wallet, split pie-chart, receipt camera,
    reminder notifications, alarm alarm, place location, tracker stats-chart, memory bulb, privacy
    shield, invite heart, plan sparkles, Zaki chat bubble, "Zaki does it for you" color-wand), in
    a soft square coloured by `kind` (tokens.ts: money yellow, people / done / trackers green,
    place / split blue, alarm / memory violet, `neutral` for housekeeping rows, else the theme) on
    `IconTile`, `Tile`, `NavRow` and sheet rows. `IconName` is typed, so a name Ionicons lacks
    fails the typecheck; a new icon must not reuse another meaning's glyph.
  - Contrast (computed 2026-11-27, all three themes): text is 4.5:1 or more on a card and on the
    mesh under the header line. For that `primary` (the filled button under white words) is
    deeper than the first orange (#CE491A / #12856E / #7659E6), `inkFaint` is only a shade
    lighter than `inkSoft`, and each kind's ink is checked on its square. `primary` is a fill and
    an icon colour, never small text: words in the theme's colour use `primaryInk`. Re-compute
    after changing a theme colour or a mesh spot (the darkest mesh pixel below the top 11%).
  - The browser preview does not flip paddingStart / paddingEnd in Arabic (the phone does): shared
    rows use paddingHorizontal. Its sample data (demo/server.web.ts, `SEED` restarts a saved
    preview) has something for every new screen.
  - From the first review round: a card that comes in a list never has a filled button (tonal;
    one filled button a screen); `Segmented` switches views, an answer to pick is chips (`Choice`,
    me/parts.tsx); a link to one part of a screen carries it (`/money?part=people`, `/list?new=1`;
    the screen uses the word up with `router.setParams`); from a screen above the tabs go to a tab
    with `router.dismissTo` (a plain `navigate` stacks a second copy of the tabs); white on the
    filled and WhatsApp fills keeps 4.5:1 under the button's 4% gloss. The launcher icon and the
    splash are native: they change with the next Android build, the in-app Zaki art over the air.

  - Design round 2 (2026-11-28, owner pick after an Impeccable critique: "The Glance" everywhere,
    the circle by person; apps/mobile/PRODUCT.md and DESIGN.md are the records; the audience is
    wide, no screen assumes a role). Step 1, Today and the circle:
    - A screen answers in numbers first: `NumberStrip` (src/ui/glance.tsx) holds two or three
      counts, a cell with 0 is left out, tapping one shows only that, the chosen one is underlined
      in near-black; red ink only on what is late or missed. Lists are `Rows` (one card, radius 18,
      `lineStrong` hairlines, rows of about 60dp with `flat`), not a card per row; a capped list
      ends in `MoreRow`; small doors are `MiniTile` in `MiniTiles`, three to a line.
    - Today (today/glance.ts, pure): the date, then one "next" line (the next dose still to come
      today, else the round in which the gam'eya pot is the reader's, else the holiday beside the
      date); the strip Needs you / Plans / Late; the inbox ranked (`rankNeeds`: a dose nobody
      marked, gam'eya money late or due today, requests, reviews, Daftar, splits, the rest) and
      capped at MAX_NEEDS = 4 with "+N more" opening in place; plans (3 beside an inbox, else 5;
      the newest late plan keeps the first place and says "Late" in red; today shows the clock
      alone, tomorrow its word); one line of doors (Lists, Tracking, A space for you).
    - Undo: `notify(text, tone, { label, onPress })` shows a snackbar for 6 s with one way back.
      It is offered only for the reader's own marks (a dose taken, "I paid" on a gam'eya or a
      split, a ticked plan: `useItems().reopen`), never for an answer another person already
      heard (a request's Yes, a Daftar Confirm). A split share is paid from Today (`pay_split`),
      and `markSplitPaid` writes the saved list.
    - A circle (app/circle/[id].tsx, circles/people.ts pure): the check-in button, then one row
      per member (`memberRows`: last check-in, and the one open thing between them and the
      reader, most pressing first: a dose of theirs nobody marked with Taken, their request with
      Yes, their homework with Review, what the reader asked them, their next dose), capped at 5;
      then the jobs as doors with their counts; then the newest 2 lines. A task names its
      assigner only by name, so a request is put on a member's row only when no other member
      shares that name. People's rows show faces and `circleStatus` ("3 need you", else the next
      dose, else the member count) from the saved copies.
    - Step 2, the Daftar and the chat. Amounts that sum a part up sit in `StatStrip` (the strip's
      card, not tappable; a headline amount carries its unit): Spending says spent, income and
      what is left of the month's budgets (only sections with a budget count); People says owed
      to you, you owe (both count the private notes too: `peopleTotals`, daftar/layout.ts) and
      what this month asks (a running gam'eya's unpaid round, shares of other people's bills);
      Splits says open bills, you owe, owed to you (`splitTotals`), and a split's row says the
      reader's side first (`splitSide`). On People what has a date comes first (gam'eyas, pocket
      money), then debts as rows in one card whose actions fold under them (`DaftarCard flat`;
      open from the start only when the entry waits for the reader's answer). The "+" sheet puts
      the open part's action first (`partFirst`); "New section" shows on Spending and as the
      last row of "Which section?". The Daftar answer is "Confirm" / "تأكيد" everywhere.
    - Chat: `DueStrip` (one line under the header, only while something is due and Today has been
      introduced: "6 need you · dose 8:00 PM", opens Today; saved copies only). The composer
      keeps 30dp under it while the keyboard is down, clear of the raised Zaki button; quick
      replies leave while the keyboard is up (a new chat keeps its starters). What Zaki sends by
      himself is labelled by its client_id prefix (`labelOf`: brief: Daily news, checkup: Your
      week, memory: Remember?), else by its kind. A forwarded bubble folds at 6 lines.
    - Step 3, Me and Plans. Me is the name card, then three titled groups (Zaki: Zaki and me,
      Daily news, What Zaki remembers; This phone: Look, City, Reminders, Advanced; Account:
      Payments, Privacy), the invite card last. Every row has a value line from saved copies only
      (memories counted from `peekMemories`, the city with the next prayer there today:
      `nextPrayer`, me/lines.ts; the running update on Advanced). Plans (/upcoming) is one `Rows`
      card per day, a late plan in red, and a tick offers Undo as on Today.
    - Not built from the round-2 brief: a plan row's sheet (move, Later, alarm, Remove), the
      circle's jobs as one line of six chips, a grouped chat "+" sheet, clocks for times on the
      Me pages, a "Someone else" chip for task links.
- Daily news brief (2026-11-27, kareem: "the user chooses topics and Zaki gives a short daily brief").
  Topics and wording in packages/shared/src/brief.ts (12 topics; free 1, Pro up to 5, limits off
  while REQUIRE_SUBSCRIPTION=0; 402 `brief_limit` opens the paywall). users.brief_topics /
  brief_time (PATCH /me; topics with no time get 08:00), migration daily_brief, phone page
  app/me/news.tsx with the Me row "Daily news". Server in apps/api/src/brief: feeds.ts (public RSS
  feeds: Masrawy for Egypt, BBC, Guardian, TechCrunch, The Verge, Motor1, ...; no key, no cost),
  rss.ts (small RSS/Atom reader, untrusted text), news.ts (fresh 30 h, no repeats, sources in
  turn; GNEWS_API_KEY switches to GNews, a paid licensed API, with the feeds as fallback),
  rules.ts (window 90 min from the user's time, 6-hour editions, prompt, `digestLines` zod check,
  `composeBrief`), send.ts. Each topic is read and summarised ONCE per language and edition for
  everyone (table brief_digests, one Haiku call, `ai_call` purpose "brief_digest" counted on the
  first user who needed it), so cost grows with topics, not users (at most 96 calls a day), and a
  brief never uses the user's AI allowance. Without a model key the brief is the headlines as they
  are. Sent from the tick before the daily budget check and not counted in DAILY_ZAKI_BUDGET (the
  user asked for it); kind "checkin", client_id `brief:<local day>:<n>`, pushed; `nextTickAt` wakes
  for the brief time while asleep or with the budget spent. Bullets are allowed here because the
  user asked for the brief. The brief never offers "ask me for more": Zaki knows only those lines.
  NEWS_BRIEF=0 stops it. Layout: its one home is Me > Daily news; from the chat by rules (no AI,
  apps/api/src/brief/chat.ts, conversation step 1a⁗): "ابعتلي أخبار الكورة كل يوم الساعة 8" adds
  topics and sets the time, "وقف أخبار الكورة" / "stop the news" removes, each answer with an Open
  card to /me/news; it needs a news word AND an every-day or stop word, so one-off news talk still
  goes to the model. Not on Today: the brief is a message, never something due.
  `npm run brief:feeds -w @fakkarni/api` lists which feeds answer; the cloud
  session can't reach them, so .github/workflows/brief-feeds.yml runs it ("[brief-feeds]").
- No-app links (2026-11-27, kareem: "no app web pages"): someone not on Zaki opens a WhatsApp link in
  any browser and answers there. Debts (/d/), splits (/s/) and invites (/i/) came first; now tasks
  (/t/) and household lists (/l/), both in apps/api/src/routes/link-pages.ts, shapes and pure rules
  in packages/shared/src/links.ts, words in apps/api/src/links/rules.ts (gender-neutral Arabic).
  - The recipe for any new one (gam'eya turns, medicine doses) is at the top of
    apps/api/src/web/link-page.ts: a unique `code` (`withFreshCode`), a GET page through
    `renderShell` + `sendPage`, answers only as POST forms (`acceptForms`, `postButton`; a link
    preview never answers) then a 303 back (`backTo`), the app user told by `postUpdate` + push,
    `PAGE_LIMIT` / `ANSWER_LIMIT`, `getAppBlock` at the end.
  - The shell (web/shell.ts) has the app's look since this change: Sunrise colours, a soft mesh,
    86% white card, pill buttons, the spark-smile tile; no emoji on buttons; a page adds its own
    CSS through `meta.css` with the shell's variables (--primary, --soft, --wash, --line…).
  - Tasks by link: table link_tasks (creator, other_name, title, note, due_at, status pending |
    accepted | declined | done | cancelled, web_views). POST /link-tasks (phone-made id), GET
    /link-tasks, POST /link-tasks/:id/share (the ask while pending, a nudge once accepted),
    /cancel. The page: accept / already done / not this time, then Done; a decline can still be
    taken on (`linkTaskNext`). Each answer: a chat line to the creator (client_id
    `linktask:<id>:<status>`) + push. Only the creator sees them: on the circle's feed as
    `link_tasks` (old servers: none) and on its Tasks screen ("+" › Send a link, /task/link).
    In /me/export; removed with the account (FK).
  - Lists by link: house_lists.share_code (POST /lists/:id/link gives the same link until DELETE
    stops it; wire `has_link`). The page lists open and recently got things, ticks and unticks,
    and adds (splitThings); a typed name is kept on the item (added_by_name / done_by_name) and in
    a `zaki_name` cookie on /l. Adds: a chat line to every person of the list, a push only to the
    one out shopping; the last open thing ticked: chat + push to all. List screen: "Send a link",
    "Stop the link".
- Forward from WhatsApp (2026-11-27, kareem: "add forward to whatsapp in a smart way"). A forwarded
  message is an ordinary chat message whose text starts with `FORWARD_MARK` ("↪ ",
  packages/shared/src/forward.ts: `markForwarded` tidies WhatsApp copies (time stamps go, the
  newest kept as "(sent …)", "<Media omitted>" / deleted lines go), `readForwarded`, `routeShare`).
  So it is saved in SQLite first, goes out through the outbox, needs no column, and old builds show
  "↪ text". Server (pipeline/conversation.ts + apps/api/src/forward/read.ts): no rule shortcut acts
  on it (money, trackers, lists, yes/no, undo, status, alarm words are someone else's), the model
  gets `forwardNote` (someone else's words, "(sent …)" dates, one item per thing, no memories, no
  money logged), memories are dropped and at most 6 plans kept, what it saved gets one card
  `forward_saved` whose Undo cancels them all (undo `items_cancel`), and a school homework list
  (`homeworkDrafts`: 2+ lines with subjects) is offered as a pending `homework_batch` card per child
  in her family circles (members marked "teen", else everyone without a grown-up role; never when
  she is a teen) that sends the batch on Yes. Forwarded words never decide the reply language
  (`userTexts` skips them). `ai_call` carries `forwarded: true`; `forward_read` counts.
  Phone: the chat's "+" has "From WhatsApp" (app/forward.tsx, paste; every build, iPhone too); on
  Android builds from 2026-11-27 Zaki is a share target (app.json intentFilters SEND text/plain,
  image/*; modules/zaki-share, optional, `take()` + "onShare"; a shared .txt chat export is read
  as words, its newest 6000 characters). Words are parked in prefs `pending_forward`
  (forward/inbox.ts) and the chat sends them when open; a photo opens /receipt?shared=<file> and
  is read at once (receipts stay the only photos). The bubble shows "Forwarded" and folds past 10
  lines. Evals: evals/cases/forward.jsonl (fwd-*).
- Local defaults by city (2026-11-27, kareem; scope from the feature study: city-level only, asked
  once). Pure data and math in packages/shared/src/local.ts: CITIES (Egypt, Saudi, UAE), COUNTRIES
  (currency, prayer method), `prayerTimes` (astronomical, within a minute or two of the official
  tables), holidays (`holidaysIn` / `holidaysBetween`: fixed days, Sham El Nessim from Orthodox
  Easter, moon-based days from HIJRI_DAYS = Umm al-Qura, "expected"; add each new year there,
  local.test.ts checks them against Node's calendar). users.city (migration user_city, wire
  `User.city`, PATCH /me {city}); never an exact spot. The city decides: the helpline country
  (`helplineFor(tz, city)`), Zaki's context (pipeline/local.ts: LOCAL, PRAYER TIMES today, HOLIDAYS
  next 30 days; a city guessed from the time zone gives prayer times and holidays only), the currency
  of new Daftar entries and splits and of the money lines (`currencyOf`: only a PICKED city changes
  money, a guess never). Phone: Me › City (app/me/city.tsx; the one home), Zaki asks once in the chat
  after the third message (lib/city-ask.ts, local line `local:city:*` with an Open card), Today puts a
  holiday that runs today or starts tomorrow beside the date (today/holiday.ts). The app's money words
  are swapped at start-up (`withCurrency`, i18n/currency.ts, prefs "city"); changing to another
  currency reloads. City row and question appear only once the server's profile carries `city`
  (`serverKnowsCity`), so an update that lands before the deploy offers nothing it can't save.
  Not swapped yet: pocket money, circle book posts and homework rewards (EGP), store prices.
- Home-screen widget (2026-11-27, Android, native; kareem's ask): modules/zaki-widget (local Expo
  module, Kotlin, RemoteViews; no JS runs in the widget). The app writes what it shows as JSON
  (`widgetData`, src/widget/data.ts, pure + tested) into SharedPreferences "zaki_widget" after every
  `itemsChanged` / `cacheRefreshed` / `dataChanged` / `needsChanged` (0.8 s debounce) and when the app
  is left; src/widget/index.ts, started from startSync. It shows the "Needs you" count and the oldest
  row (header pill, opens Today), the next repeating reminder ("next dose": its next 12 occurrences
  from the same anchor as notifications/plan.ts), the next 3 one-off plans (8 sent, so later ones move
  up as times pass) with a Done button each, and Talk to Zaki / Remind me. Times are instants and the
  widget writes them itself (android.icu, Latin digits in Arabic), dropping a plan an hour after its
  last time on its own redraws (system period 30 min). Two layouts (zaki_widget_ltr / _rtl, keep them
  in step) so it follows the app's language. Links are fakkarni://widget/<chat|remind|today|plans>,
  mapped by src/app/+native-intent.tsx (`widgetRoute`); every other link passes through. Done hides
  the row at once (2 days, or until new data) and queues the tap; the app answers it on start, on
  return, or at once through the module's onDone event while it runs: a plan closes like a tick in
  Today (local first, PATCH via writeOrQueue), a dose says `doneSay` in the chat like Done on its
  notification. A tap made while the app never opens again stays queued (its reminders still ring).
  It follows the Layout map: the app's card (near-white, large radius), near-black ink, words in
  `primaryInk`, one filled button (Talk to Zaki), soft `primarySoft` fills, Zaki's art, all in the
  user's theme (drawables zaki_widget_<mark|button|pill|check>_<sunrise|mint|cloud>; add a theme
  there too), and "Needs you" worded as on Today. Its row lives in Me › Reminders ("Home screen
  widget", icon apps, kind neutral; `requestPinAppWidget`, else how-to text), not on Me itself.
  Sign-out / delete clears it (db/reset.ts). Optional module: older builds, iPhone and Expo Go skip it.
- Care circles (2026-11-27, kareem: "care circles"; brothers and sisters share a parent's medicine
  times). Tables care_meds / care_doses (migration care_circles), routes apps/api/src/routes/care.ts,
  rules and wording apps/api/src/care/rules.ts (pure), writes care/store.ts, shared shape, `guessDose`
  and limits in packages/shared/src/care.ts. A medicine belongs to a circle (every member sees it):
  who takes it (a member or a typed name), name and dose as the doctor wrote them, local "HH:MM"
  times (≤ 6) in the creator's time zone, who is reminded (members), and how long Zaki waits
  before telling the family (30 / 60 / 120 min). Any member marks a dose taken or skipped (within
  24 h; POST /care/meds/:id/doses, `open` undoes). Its own pg-boss queue "care-tick" every minute
  (care/tick.ts): the reminder at the dose time to the people reminded, then the missed line to
  every member but the one who takes it; both are chat lines (kind "update", client_id
  `care:<medId>:<ms>:remind|missed`) + push, the reminder with an "Mark as taken" card (payload
  `care_dose`, a plain chat yes answers it). Medicine times ignore waking hours and Zaki's daily
  budget (the family asked for them). A mark after the family was told is told to them too.
  Delete: the one who added it or the circle owner. Leaving a circle drops the member from its
  reminders. In /bootstrap, PARSERS, prefetchAll, /me/export, DELETE /me. Free, no AI call.
  - Never medical advice: no dose suggestions, interactions or "is it safe"; every screen carries
    the "Reminders and a record only. Follow the doctor's advice." line. Do not add advice.
  - Phone (Layout map): home is the circle's Medicine tile → /circle/care?id= (list, "+");
    /care/new (?circle= or ?edit=), /care/[id] (today, 7 days, Edit, Pause, Delete). A dose due or
    missed shows first in Today's "Needs you" with Taken; the chat "+" offers "Medicine times" for
    family circles. Entry points show only once GET /care answered (old servers: nothing new).

- Core loop, deeper not bigger (2026-11-28, kareem: "money and tasks between family members that
  nobody has to chase"; no new features; report progress only in numbers).
  - Eval set: evals/family/family.jsonl (200 synthetic Egyptian family messages: Arabic, Franco,
    English, messy; built by make.py) and evals/family-holdout (81, a different household, written
    before any run). Scored per field (action incl. debt direction, amount, person/book/circle,
    time) by evals/family-score.ts: `npx tsx run.ts --brain rules --set family|family-holdout` in
    evals, `--brain cloud` with a key. Rule engine 2026-11-28: 131/200 → 196/200 after the error
    analysis; holdout 72/81 unseen → 80/81. evals/family.test.ts fails CI under 95%. The cloud model
    is not scored yet (no key). Real family messages are still wanted: add them as `source: "real"`.
  - PEOPLE (pipeline/people.ts, pure): per person the money both ways (Daftar + debt notes), debts
    paid back in 180 days and how fast, open asks both ways, circles and memories; the 12 most
    relevant (named in the chat first) go into the context and the persona uses them unasked. Code
    replies add the running total after a new debt (`runningTotal`).
  - Follow-ups for people without the app (proactive/chase.ts pure, tick `sendChase`): Zaki never
    messages them; it tells the user, with a card that opens WhatsApp with the text ready (an
    https route: ActionCards opens it with Linking). Fixed steps per open Daftar entry or task link
    (STEPS), each once (client_id `chase:<subject>`), a missed step skipped, 10:00-21:00 local in
    waking hours, never in Friday prayer or within 30 min of the user's message, one a day, inside
    DAILY_ZAKI_BUDGET. Needs PUBLIC_URL for the link text (server.ts passes it to the tick).
  - Funnel and feature touch (apps/api/src/analytics/funnel.ts, shown on /admin): sign-up, first
    action, invite, accepted, week-2 return per sign-up week, worked out from stored rows; people
    per feature in 7 days; follow-ups answered within 3 days.
  - Hiding (packages/shared/src/features.ts): a feature fewer than 5% of weekly active people touch
    loses its entry points (circle tiles, chat "+" rows) for people with nothing in it, only from
    MIN_WEEKLY_USERS_TO_HIDE (200) active people and after its first 4 weeks (FEATURE_SINCE: add a
    new feature there). Routes and chat still work; the core loop never hides. GET /me carries
    `hidden_features` (refreshed hourly in the background per process; FEATURE_HIDING=0 turns it
    off). New entry points for a hideable feature check `showsFeature`.

- Every feature fully flexible (2026-11-28, kareem: "options within every feature, Notion-like, but Zaki
  builds it"; plan doc https://claude.ai/artifact/XFmAYVA2UThzzHieR5DD8c). Step 1, repeats and amounts that bend:
  - Repeat rule (packages/shared/src/repeat-rule.ts, pure + tested): `RepeatRule` {freq hour/day/week/month/
    year, every, days, month_day (-1 = last), nth, month, times, start, until, count, skip}; `parseRepeat`
    reads Arabic, Franco and English ("كل حد وتلات", "يوم 1 كل شهر", "every other week", "ما عدا الجمعة",
    "أيام الشغل", "لمدة 3 أيام", "until 7 dec", "كل 8 ساعات لمدة يومين"); `ruleOccurrences(rule, tz, after,
    max)` in the user's zone with Intl only; `describeRule` for rows and replies. Plain "every hour / every
    day" stay on `repeat_every_minutes` (`isPlainInterval`). Items carry `repeat_rule` and `money` (JSON
    columns, migration flex_repeat_money; phone SQLite v7; wire fields default null, so old builds ignore them).
  - Code reads it, never the model (the strict `respond` schema must not grow): apps/api/src/pipeline/flex.ts
    `flexActions` (pure) runs after the rule engine in phone mode and after the model in cloud mode (step
    3b″), on the same input the evals use: part of a debt paid back → app action `daftar_payment` (a debt
    item drops now with Undo `debt_amount`; a Daftar entry the other person sees is a pending card, then
    `payPart` adds to daftar_entries.paid, tells them, and settles at 0); a loan "على 4 شهور" → a monthly
    instalment reminder with `money.kind = instalment` (once per person); "النت 300 كل شهر" → a bill reminder
    (`money.kind = bill`, not logged today: `matchMoneyLog` skips repeats); otherwise the rule goes on what
    the turn made. Working days follow the city (UAE Mon–Fri, else Sun–Thu).
  - Done on a rule reminder (chat, PATCH /items) moves it to its next time and closes it only when none is
    left; the tick does the same when it comes due. The phone schedules the rule's next 16 times in its own
    zone (notifications/plan.ts), the widget and Today list it with the repeating ones, Plans rows show
    `describeRule`, the Daftar shows what is left and "X of Y paid back". Totals count what is left.
  - Evals: evals/flex (139 cases + 62-case holdout written before the code; `npx tsx flex.ts --set
    flex|holdout` in evals; flex.test.ts gates both at 95%). 2026-11-28: 15.1% → 100%, holdout unseen 96.8% →
    100%; family 196/200 and 80/81 unchanged (family.test.ts runs the engine plus flexActions).

  Step 2, details and chores by turns:
  - Details on any plan (packages/shared/src/details.ts, pure): `findDetails` reads links, Egyptian phone
    numbers, "label: value" parts after the plan's own words, and known bare labels ("رقمه 0101…", "ticket
    number 318", "size 36"); known labels map to keys (code, phone, address, place, link, size, note), any
    other label is kept in the user's words. Items carry `details` [{key, value}] (≤ 8, JSON column,
    migration details_rotations; phone SQLite v8). "ضيف على <plan>: …" / "add to <plan>: …" adds to an open
    plan (`mergeDetails`; a same key replaces, notes add). Plan rows show the first detail.
  - Chores by turns (packages/shared/src/rotation.ts `parseRotation`: a turn word, 2+ people, a repeat):
    flex.ts turns it into app action `rotate_chore` (people, title, repeat_rule), a pending card (it reaches
    others); confirmed, apps/api/src/rotations/store.ts makes a rotations row (people [{name, user_id}],
    names resolved to members of the circle most of them are in). `runRotationTick` rides on the care-tick
    minute: a member whose turn it is gets a chat line + push (client_id `turn:<id>:<ms>:<user>`), and the
    creator is told when it is someone else's turn; outside the daily budget. GET /rotations (in /bootstrap,
    PARSERS, prefetchAll), POST /rotations/:id/skip|stop; /me/export `rotations`. Home: Plans, "By turns".
  - Evals: evals/flex2 (74 cases + 40-case holdout, written first; `npx tsx flex.ts --dir flex2 [--set
    holdout]`): 18.9% → 74/74, holdout 25.0% → 39/40 unseen → 40/40.

  Step 3, views in words and templates:
  - Views (packages/shared/src/views.ts `parseView`): spending (section, period), debts with a person, plans
    (today / tomorrow / week / month), tasks (given to a person, or waiting for me), the household list; a
    number in the message means a record, not a question. Answered by code from the user's rows
    (apps/api/src/views/answer.ts `answerView`, also used by GET /views), never by the model. "ثبتلي … على
    النهارده" / "pin …" pins it (users.pinned_views, ≤ 4, the oldest goes; Undo `unpin_view`); Today shows the
    pinned answers as tiles (Open / Unpin).
  - Templates (`parseTemplateSave` / `parseTemplateUse`, table templates, unique name per user): "اعمل قالب
    لشنطة المدرسة: كراسات، أقلام" saves (Undo `template`); "استخدم قالب شنطة المدرسة بكرة 7" makes its things
    as tasks with one reminder on the first (a bare 1–7 is the morning here: a checklist is got ready ahead).
    The user's templates are loaded only when the message could use one (`mayUseTemplate`). Plans lists them.
  - Both are conversation step 1a⁗′ (apps/api/src/views/chat.ts, no AI call, both brains), running the same
    flexActions the eval runs. GET /views and /templates are in /bootstrap, PARSERS and prefetchAll; /me/export
    has templates and pinned_views; migration views_templates.
  - Evals: evals/flex3 (52 cases + 25-case holdout, written first; `npx tsx flex.ts --dir flex3 [--set holdout]`):
    51/52 (an English name for an Arabic template is not matched), holdout 23/25 first run → 25/25.

- Launch targets (2026-11-29, kareem's "weekly must-have" brief): apps/api/src/analytics/targets.ts
  computes every target from stored rows (definitions at the top of the file and on /admin; change
  them only with kareem): weekly active circles (2+ members each did a meaningful action in 7 days),
  things nobody had to chase (done within 24 h of Zaki's nudge with no person nudging; doses 2 h),
  follow-up question rate (`chat_intent` props.q), free AI cost per active free user, crash-free
  sessions (app `session_start` {crashed_last}, src/lib/measures.ts + crash-watch-logic.ts), fresh
  data (`refresh_done` {ms, ok}), cloud reply times, and the closed-test cohort (`/admin?since=`).
  Full-app eval: evals/week (300-message holdout frozen by sha256 in evals/week.test.ts, 102 dev);
  `npx tsx week/run.ts --set dev|holdout` in evals. Baseline in docs/baseline.md, progress in
  docs/progress.md.

- Prompt coach (2026-11-29, kareem: "after every input and output: how could I have asked Zaki
  better? Not only clearer, 100 times better results"). packages/shared/src/coach.ts (pure, no AI
  call): `coachTip` returns one stronger version of the user's message, their own words plus a
  verified upgrade (time, repeat set once, place, payback day worded by who pays, amount, Daftar
  section, deadline for the person asked); the stronger message is read again by `understand` and
  shown only when it then does that thing with nothing left to ask. Quiet for small talk,
  questions, crisis, forwarded text, answers to Zaki's question, long text and complete messages.
  Phone (chat/coach.ts pure, coach-store.ts): computed as the message is sent from saved copies
  only, shown under Zaki's reply (CoachTip, "Use it" fills the composer); a kind shows at most 3
  times and never after the user's own message used it (`skillsUsed`, prefs "coach"); off in
  Me › Zaki and me (prefs "coach_tips" = "0"). Events coach_shown/used/closed/learned go through
  `trackNew` (own batches, so a server from before them drops only those). Evals: evals/coach
  (70 cases 70/70; holdout written first, 41/41 unseen), evals/coach.test.ts also checks every
  tip on the family sets.

- Understanding pass (2026-11-30, same brief): `looseSplit` (understand/index.ts) splits a message at
  commas and "and / و" only when every piece does something and the pieces do more than the whole
  (same thing twice, tracker messages, payback clauses and day lists stay whole); `severalRequests`
  makes the one-thing shortcuts in conversation.ts step aside. Name-first jobs ("ليلى تنام ٩",
  "Selim takes the trash") in `implicitTask` need a time, two people or a chore verb. Money: sections
  by meaning (`categoryOf`, money/rules.ts) and bare "بنزين ٤٠٠". Doses from chat: care/chat.ts
  `careFastPath` ("بابا خد الأملور"). evals/week holdout 161 → 192/300.

## Milestones (PRD §8)
- [x] M1 Skeleton: monorepo, Expo placeholder screens, Fastify /health, Prisma schema, shared zod types, vitest
- [x] M2 Capture and local storage: chat UI, SQLite, outbox sync, POST/GET /messages
- [x] M3 Conversation and memory: persona, pipeline, Saved chip fixes, evals (101 cases; extraction ≥98%, native review of evals/out/review.csv still pending). Reply streaming came later (2026-11-26, see the repo notes).
- [x] M4 Notifications: local reminders + quick replies, push registration, pg-boss proactive messages with auto-slowdown
- [x] M5 Auth, sync and screens: Supabase sign-in (email link, phone OTP, Apple, Google), account linking + full sync, Upcoming/Money/Settings/Memories, export, delete. Home-screen widget: Android since 2026-11-27 (see "Home-screen widget" in the repo notes); iPhone not yet.
- [x] M6 Paywall: RevenueCat purchase/restore, webhook + refresh, chat lock (data readable), trial-ending notice
- [x] M7 Hardening: Sentry, rate limits + daily cap, retries, admin dashboard with AI cost per user, EAS profiles, Dockerfile. Store submission steps are manual (see README launch checklist).
