# Progress: "make Zaki the app a family can't run their week without"

Brief: kareem, 2026-11-29 (project thread "Make Zaki a family's weekly must-have"). Launch about
26 Jan 2027; Play closed test (12 testers × 14 days) about 8–22 Jan 2027. Any new session can
resume from this file alone. Numbers come from docs/baseline.md unless they say otherwise.

## Current phase

Phase 1, measure (no product changes). Started 2026-11-29 22:52Z.

## Latest numbers (2026-11-29)

| Measure | Now | Target |
|---|---|---|
| evals/week holdout 300, phone mode (code decides) | 161/300 (53.7%) → 192/300 (64.0%) on 2026-11-30 | ≥ 97% |
| evals/week dev 102 | 64/102 → 85/102 | |
| family set / old holdout, rule engine | 196/200 → 197/200 / 80/81 | 199/200 |
| Cloud model, any set | not measured | ≥ 97% |
| Follow-up questions | 27/300 turns (9.0%; 22 not needed) | < 10% |
| AI reply live, first words / whole | 1.4–3.5 s / 2.7–4.9 s (US runner) | < 1 s / < 2 s p90 |
| Pixel 8 live p50 / p90 | not measured | |
| Every tab fresh | 0.26–0.37 s live | < 0.5 s |
| Crash-free sessions | not measured | ≥ 99.5% |

## Done

- Read CLAUDE.md and memory; conflicts sent to kareem (voice notes, /admin is server code and
  needs a deploy, Pixel timing needs his phone, crash-free needs a Sentry token).
- Baseline of every eval, perf, perf:quiet and the live smoke test (docs/baseline.md).
- evals/week: 300-message holdout frozen (sha256 in evals/week.test.ts), 102-message dev set,
  and evals/week/run.ts, which scores every feature through the real app.
- Fixed a test whose fixed date passed (circles referral Pro).

- 2026-11-30 (kareem: "whatever needs me you do it"): /admin measures merged (#101) and deployed;
  understanding pass (several asks in one message, name-first jobs, money sections by meaning and
  bare amounts, doses marked from chat, list adds, the "السعه" typo): holdout 161 → 192/300,
  follow-ups 27 → 26/300, honest 300/300; no older eval set went down.

## In progress

- /admin: the missing measures (weekly active circles by the agreed definition, things nobody had
  to chase, follow-up question rate, free AI cost per active user per month, day-14 and invite
  tracking for the closed test). Definitions wait for kareem's OK.

## Next

- Phase 2: walk every screen in the browser preview, Arabic and English.
- Phase 3: one-page ranked plan of the 15 biggest gaps, then wait for kareem's pick.

## Blocked / waiting on kareem

- About $5 API credit for the cloud-model score (ask comes with a run budget).
- 20–30 real anonymized family messages to check the synthetic set.
- OK on the definitions (weekly active circle, "nobody had to chase" window X).
- Server deploy of the /admin measures (needs his yes).
- Sentry auth token on Railway for crash-free sessions (his setting).
