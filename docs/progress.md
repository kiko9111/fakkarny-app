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

## 2026-11-30 morning (kareem: "finalize", then "you finalize")

- Deployed 23:58Z (main 52bf507, #101-#103) and sent over the air; live smoke test passed
  (/health pid 1, /bootstrap 200, x-reply-stream 1, both phone clients green). Live from a US
  runner: first words 1.7-2.0 s, whole reply 2.7-3.1 s.
- Plan locked (doc https://claude.ai/artifact/DQeS723sPGQjZbhqZ1or5Q): understanding first.
- Understanding round 1: evals/week dev 85 -> 97/102, frozen holdout 192 -> 198/300
  (follow-ups 26/300, honest 300/300). Family 197/200, family holdout 80/81, cases 195/200,
  holdout-holdout5, flex 1-3 unchanged.

- #104 deployed (65e2d81); live smoke test 08:40Z passed.
- Understanding round 2: 57 written stand-in dev messages (ids `-s2-`) for jobs for family,
  several asks, lists, forwards, doses, money and times. evals/week dev 137/159 -> 156/159
  (98.1%); frozen holdout 198 -> 199-202/300 (dose cases move with the clock). The dev gain
  barely reached the holdout: stand-ins written by us do not stand in for real wording, so
  real family messages are now the main thing that moves understanding. Every other set
  unchanged (family 197/200, family holdout 80/81, cases 195/200, holdouts 1-5, flex 1-3).

## In progress

- Understanding round 3: the holdout's biggest failure kinds are missing jobs for family (17),
  missing reminders (16), follow-up questions instead of acting (12), list adds (9).

## Next

- Phase 2: walk every screen in the browser preview, Arabic and English.

## Blocked / waiting on kareem

- About $5 API credit for the cloud-model score (one run about $1, est.).
- 20-30 real anonymized family messages to check the synthetic set.
- 30 messages from his Pixel for real reply times on /admin.
