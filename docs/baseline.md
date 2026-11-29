# Baseline, 2026-11-29 (before any change in the "weekly must-have" thread)

Every number below was measured on 2026-11-29 between 22:54 and 23:30 UTC on main at b3db594
(the code live since the 2026-11-29 00:06Z deploy), unless it says *estimated* or *not measured*.
How to re-run each one is under it. Targets are from kareem's brief (launch 26 Jan 2027).

## Understanding (does Zaki do the right thing with a message)

| Set | What runs | Result | Target |
|---|---|---|---|
| **evals/week holdout (300, new, frozen)** | the real app, phone mode (code decides) | **161/300 = 53.7% fully right** | ≥ 97% |
| evals/week dev (102, new) | same | 64/102 = 62.7% | (iteration set) |
| evals/family (200) | rule engine only | 196/200 | 199/200 |
| evals/family-holdout (81) | rule engine only | 80/81 | (old holdout) |
| evals/cases (200) | rule engine only | 195/200 | |
| holdout, holdout2..5 | rule engine only | 107/107, 111/112, 71/71, 132/132, 114/114 | |
| flex / flex2 / flex3 (+ holdouts) | rule engine + flexActions | 139/139, 74/74, 51/52 (62/62, 40/40, 25/25) | |
| Any set, cloud model | `--brain cloud` | **not measured** (no API key) | ≥ 97% |

Why the new holdout scores so much lower than the old sets: the old sets score the rule engine's
reading of one narrow kind of message (debts, tasks, reminders) and were tuned on; the new set
runs every message through the whole app and covers the whole week (lists, doses, gam'eya,
forwards, several things in one message, questions), and nothing was tuned on it.

Holdout 300, fields: action 177/300 (59.0%), amount 51/84 (60.7%), person 107/198 (54.0%),
time 57/96 (59.4%), honest reply 300/300 (100%: no reply said something was saved when nothing was).

Holdout 300 by area (fully right): reminders 46/60, owed 12/21, I owe 6/8, settle 5/8, part paid
3/5, nudge 0/3, assign 16/40, spending 11/30, list 13/25, **several at once 0/20**, forwards 5/15,
medicine 3/12, gam'eya 8/10, trackers 5/8, split 4/8, questions 11/12, talk only 13/15.
By language: Arabic 63/113, Franco 44/88, mixed 22/45, English 32/54.

Turns where Zaki asked a follow-up question: **27/300 = 9.0%** (target < 10%), of which 22 were
not needed (the message had what was needed).

Failure kinds on the holdout (counts): missing assign 28, missing reminder 23, asked instead of
acting 15, missing list add 15, missing spending log 14, extra reminder 11, wrong section 9,
missing dose 8, missing debt 6+3, missing nudge 5, wrong time 4, missing settle 4, missing split 4.

Re-run: `WEEK_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fakkarni_week npx tsx week/run.ts --set dev|holdout [--brain cloud]` in evals
(migrate the database first). Rule-engine sets: `npx tsx run.ts --brain rules --set <set>`; flex: `npx tsx flex.ts --dir flexN [--set holdout]`.

## Speed

Live (smoke test run 46320803512, 2026-11-29 22:59Z, GitHub runner in the US, server in
Amsterdam `europe-west4-drams3a`; the runner's own network trip is ~0.18 s of every number):

| What | Live now | Target |
|---|---|---|
| AI reply, first words (streamed, 5 turns) | 1.40, 1.93, 2.47, 3.47 s (the 4th turn) ; server says model's first words at 1.69–3.72 s | < 1 s |
| AI reply, whole (streamed) | 2.73–4.94 s | < 2 s at p90 |
| AI reply, plain POST (4 turns) | 2.16–3.00 s | |
| Turn the rules answer ("شكرا") | 0.29–0.31 s | |
| One tab's GET | 0.19–0.47 s (/tasks and /daftar 0.44–0.47 s) | |
| Every tab in one request (GET /bootstrap), fresh account | 0.26–0.37 s | fresh data < 0.5 s |
| Server's own part of an AI turn (rules + context) | 68–81 ms | |
| Pixel 8, live, 30 runs, p50 / p90 | **not measured** (needs kareem's phone; the app reports `app:chat_reply` to /admin) | first words < 1 s, whole < 2 s |

The model is almost all of a reply's wait: rules + context end at ~70 ms, the first words come
1.6–3.6 s later. A tab already opens from the saved copy in memory (no wait); refreshing it is
the 0.26–0.37 s above.

Local harness (`npm run perf -w @fakkarni/evals -- --rtt 20`, 0.02 s per database round trip,
the live server's distance to its database since the region move): every tab in one request
0.235 s (56 round trips); a tap 0.09–0.26 s; a chat turn besides the model 0.12–0.31 s (money by
rules 35 round trips, the most). After 35 quiet seconds (`perf:quiet --rtt 20`): every tab 0.19 s
vs 0.18 s right after; one tab 0.05 vs 0.02 s; a chat turn 0.19 vs 0.18 s.

## Reliability

- Test suite: 1,222 tests in 4 workspaces; **1 failed on main** (a fixed date in a referral test
  passed on 2026-11-29; fixed in this branch). API database tests ran (0 skipped).
- Live e2e walk (two people, every shared feature) against production: passed, with this
  commit's phone client and with the installed build's client (e47c0d0).
- Crash-free sessions: **not measured** (Sentry is in the app; /admin cannot read it without a
  Sentry token).
- Free AI cost per active user per month: about $0.05 (*estimated* in the brief; /admin shows
  the 30-day cost per active user, no real users yet).

## Growth (closed test only)

Weekly active circles 0, testers active on day 14 —, testers who invited someone who joined —,
"things nobody had to chase" not measured. No real users yet.
