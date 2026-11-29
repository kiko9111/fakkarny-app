/**
 * The launch targets on /admin (weekly must-have thread, 2026-11-29): every number kareem's brief
 * names, worked out from stored rows. Counts and times only: never words, names or amounts.
 *
 * Definitions (proposed 2026-11-29, written here and on the dashboard; change them only with kareem):
 * - Weekly active circle: a circle where at least 2 members each did a MEANINGFUL ACTION in that
 *   circle in the last 7 days. Meaningful: asked, accepted, finished or handed in a task; added or
 *   answered a shared Daftar entry; logged into a shared book; added or ticked a shared list item;
 *   marked a dose; ticked a gam'eya payment; checked in or answered an invitation; commented; logged
 *   a shared tracker; made a group split. Not meaningful: opening the app, reactions, Zaki's own lines.
 * - Thing nobody had to chase: done after a Zaki nudge, with no person nudging in between:
 *   a plan or task closed within CHASE_WINDOW_HOURS of Zaki's reminder or status check for it, and
 *   (for a task someone asked) no "nudge" from the asker in that time; a debt closed within the
 *   window of Zaki's status check or follow-up for it; a dose marked taken within
 *   DOSE_WINDOW_MINUTES of Zaki's reminder and before the family was told it was missed.
 * - Follow-up question: a turn where Zaki did nothing and asked a question, followed within
 *   10 minutes by a turn of the same person that did act (the question was needed to act),
 *   as a share of turns that acted.
 * - Free AI cost per active user per month: 30 days of model cost of people without Pro, divided
 *   by the people without Pro who wrote to Zaki in those 30 days.
 * - Crash-free sessions: app starts (app:session_start) whose previous run did not end in a fatal
 *   JavaScript error. Native crashes are not seen (they need Sentry's numbers).
 * - Closed-test cohort: people who signed up since `cohortSince`; active on day 14 = wrote to Zaki
 *   or did a meaningful action 13 to 15 days after signing up; invited someone who joined = a
 *   circle invite of theirs with a join, or someone signed up with their personal code.
 */
import type { PrismaClient } from "../generated/prisma/client";

export const CHASE_WINDOW_HOURS = 24;
export const DOSE_WINDOW_MINUTES = 120;
export const FOLLOW_UP_WINDOW_MINUTES = 10;

/** Every meaningful action as (circle_id, user_id text, at). Shared by the circle and cohort counts. */
const ACTS_SQL = `
  SELECT t.circle_id, t.assigner_id::text AS user_id, t.created_at AS at FROM circle_tasks t
  UNION ALL SELECT t.circle_id, t.assignee_id::text, t.responded_at FROM circle_tasks t WHERE t.responded_at IS NOT NULL
  UNION ALL SELECT t.circle_id, t.assignee_id::text, t.done_at FROM circle_tasks t WHERE t.done_at IS NOT NULL
  UNION ALL SELECT t.circle_id, t.assignee_id::text, t.submitted_at FROM circle_tasks t WHERE t.submitted_at IS NOT NULL
  UNION ALL SELECT d.circle_id, d.creator_id::text, d.created_at FROM daftar_entries d WHERE d.circle_id IS NOT NULL
  UNION ALL SELECT d.circle_id, d.other_user_id::text, d.responded_at FROM daftar_entries d WHERE d.circle_id IS NOT NULL AND d.other_user_id IS NOT NULL AND d.responded_at IS NOT NULL
  UNION ALL SELECT s.circle_id, e.user_id::text, e.at FROM money_entries e JOIN money_sections s ON s.id = e.section_id WHERE s.circle_id IS NOT NULL
  UNION ALL SELECT l.circle_id, i.added_by_id::text, i.created_at FROM house_list_items i JOIN house_lists l ON l.id = i.list_id WHERE l.circle_id IS NOT NULL AND i.added_by_id IS NOT NULL
  UNION ALL SELECT l.circle_id, i.done_by_id::text, i.done_at FROM house_list_items i JOIN house_lists l ON l.id = i.list_id WHERE l.circle_id IS NOT NULL AND i.done_by_id IS NOT NULL AND i.done_at IS NOT NULL
  UNION ALL SELECT m.circle_id, d.by_user_id::text, d.marked_at FROM care_doses d JOIN care_meds m ON m.id = d.med_id WHERE d.by_user_id IS NOT NULL AND d.marked_at IS NOT NULL
  UNION ALL SELECT g.circle_id, p.marked_by, p.created_at FROM gameya_payments p JOIN gameyas g ON g.id = p.gameya_id WHERE g.circle_id IS NOT NULL
  UNION ALL SELECT p.circle_id, p.actor_id::text, p.created_at FROM circle_posts p WHERE p.actor_id IS NOT NULL AND (p.event LIKE 'checkin:%' OR p.event LIKE 'rsvp:%')
  UNION ALL SELECT p.circle_id, c.user_id::text, c.created_at FROM post_comments c JOIN circle_posts p ON p.id = c.post_id WHERE c.user_id IS NOT NULL
  UNION ALL SELECT t.circle_id, t.user_id::text, e.at FROM tracker_entries e JOIN trackers t ON t.id = e.tracker_id WHERE t.circle_id IS NOT NULL
  UNION ALL SELECT s.circle_id, s.user_id::text, s.created_at FROM splits s WHERE s.circle_id IS NOT NULL
`;

export interface Targets {
  definitions: Record<string, string>;
  weekly_active_circles: number;
  family_circles: number;
  nobody_chased_7d: { total: number; tasks: number; debts: number; doses: number; per_family: number | null };
  follow_up_7d: { follow_ups: number; act_turns: number; share: number | null };
  free_ai_30d: { cost_usd: number; active_free_users: number; per_user_usd: number | null };
  crash_free_7d: { sessions: number; crashed: number; share: number | null };
  /** Phones (people) seen in 24 h and how many run the newest update seen (first appeared last). */
  update_reach_24h: { phones: number; newest: string | null; on_newest: number; share: number | null };
  fresh_data_24h: { refreshes: number; p50_ms: number | null; p90_ms: number | null };
  phone_reply_24h: { turns: number; first_p50_ms: number | null; first_p90_ms: number | null; total_p50_ms: number | null; total_p90_ms: number | null };
  cohort: { since: string; signed_up: number; ripe_for_day_14: number; active_day_14: number; invited_joined: number };
}

export async function launchTargets(prisma: PrismaClient, now: Date, cohortSince: Date): Promise<Targets> {
  const week = new Date(now.getTime() - 7 * 86400_000);
  const day = new Date(now.getTime() - 86400_000);
  const month = new Date(now.getTime() - 30 * 86400_000);
  const chase = `${CHASE_WINDOW_HOURS} hours`;
  const dose = `${DOSE_WINDOW_MINUTES} minutes`;
  const fu = `${FOLLOW_UP_WINDOW_MINUTES} minutes`;

  const [circles, families, chased, follow, freeAi, crash, fresh, phone, cohort, reach] = await Promise.all([
    prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `WITH acts AS (${ACTS_SQL})
       SELECT COUNT(*) AS n FROM (
         SELECT a.circle_id FROM acts a JOIN circle_members cm ON cm.circle_id = a.circle_id AND cm.user_id::text = a.user_id
         WHERE a.at >= $1 AND a.at <= $2 GROUP BY a.circle_id HAVING COUNT(DISTINCT a.user_id) >= 2
       ) x`, week, now),
    prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT COUNT(*) AS n FROM circles c WHERE c.kind = 'family' AND (SELECT COUNT(*) FROM circle_members m WHERE m.circle_id = c.id) >= 2`),
    prisma.$queryRawUnsafe<{ tasks: bigint; debts: bigint; doses: bigint }[]>(
      `WITH fam AS (
         SELECT DISTINCT m.user_id FROM circle_members m JOIN circles c ON c.id = m.circle_id
         WHERE c.kind = 'family' AND (SELECT COUNT(*) FROM circle_members x WHERE x.circle_id = c.id) >= 2
       )
       SELECT
         (SELECT COUNT(*) FROM items i
           WHERE i.user_id IN (SELECT user_id FROM fam) AND i.type IN ('task', 'reminder') AND i.status = 'done' AND i.done_at >= $1 AND i.done_at <= $2
             AND EXISTS (SELECT 1 FROM messages z WHERE z.user_id = i.user_id AND z.role = 'friend'
                 AND (z.client_id LIKE 'reminder:' || i.id::text || ':%' OR z.client_id LIKE 'status:item:' || i.id::text || ':%')
                 AND z.created_at <= i.done_at AND z.created_at >= i.done_at - interval '${chase}')
             AND NOT EXISTS (SELECT 1 FROM circle_tasks t WHERE t.item_id = i.id AND t.last_nudge_at IS NOT NULL
                 AND t.last_nudge_at <= i.done_at AND t.last_nudge_at >= i.done_at - interval '${chase}')) AS tasks,
         (SELECT COUNT(*) FROM items i
           WHERE i.user_id IN (SELECT user_id FROM fam) AND i.type = 'debt' AND i.status = 'done' AND i.done_at >= $1 AND i.done_at <= $2
             AND EXISTS (SELECT 1 FROM messages z WHERE z.user_id = i.user_id AND z.role = 'friend'
                 AND z.client_id LIKE 'status:item:' || i.id::text || ':%' AND z.created_at <= i.done_at AND z.created_at >= i.done_at - interval '${chase}'))
         + (SELECT COUNT(*) FROM daftar_entries d
           WHERE d.creator_id IN (SELECT user_id FROM fam) AND d.status = 'settled' AND d.settled_at >= $1 AND d.settled_at <= $2
             AND EXISTS (SELECT 1 FROM messages z WHERE z.user_id = d.creator_id AND z.role = 'friend'
                 AND z.client_id LIKE 'chase:daftar:' || d.id::text || ':%' AND z.created_at <= d.settled_at AND z.created_at >= d.settled_at - interval '${chase}')) AS debts,
         (SELECT COUNT(*) FROM care_doses d
           WHERE d.status = 'taken' AND d.marked_at >= $1 AND d.marked_at <= $2 AND d.reminded_at IS NOT NULL
             AND d.marked_at >= d.reminded_at AND d.marked_at <= d.reminded_at + interval '${dose}'
             AND (d.alerted_at IS NULL OR d.alerted_at > d.marked_at)) AS doses`, week, now),
    prisma.$queryRawUnsafe<{ follow_ups: bigint; acts: bigint }[]>(
      `WITH t AS (
         SELECT user_id, created_at, props_json->>'intent' AS intent, props_json->>'q' AS q,
                LEAD(props_json->>'intent') OVER (PARTITION BY user_id ORDER BY created_at) AS next_intent,
                LEAD(created_at) OVER (PARTITION BY user_id ORDER BY created_at) AS next_at
         FROM events WHERE name = 'chat_intent' AND created_at >= $1 AND created_at <= $2
       )
       SELECT COUNT(*) FILTER (WHERE intent = 'talk' AND q = '1' AND next_intent = 'act' AND next_at <= created_at + interval '${fu}') AS follow_ups,
              COUNT(*) FILTER (WHERE intent = 'act') AS acts FROM t`, week, now),
    prisma.$queryRawUnsafe<{ cost: number | null; users: bigint }[]>(
      `WITH free AS (
         SELECT u.id FROM users u WHERE u.plan NOT IN ('trial', 'monthly', 'yearly') AND (u.bonus_pro_until IS NULL OR u.bonus_pro_until < $2)
       )
       SELECT (SELECT COALESCE(SUM((e.props_json->>'cost_usd')::float), 0) FROM events e WHERE e.name = 'ai_call' AND e.created_at >= $1 AND e.user_id IN (SELECT id FROM free)) AS cost,
              (SELECT COUNT(*) FROM users u WHERE u.id IN (SELECT id FROM free) AND u.last_user_message_at >= $1) AS users`, month, now),
    prisma.$queryRawUnsafe<{ sessions: bigint; crashed: bigint }[]>(
      `SELECT COUNT(*) AS sessions, COUNT(*) FILTER (WHERE props_json->>'crashed_last' = 'true') AS crashed
       FROM events WHERE name = 'app:session_start' AND created_at >= $1 AND created_at <= $2`, week, now),
    prisma.$queryRawUnsafe<{ n: bigint; p50: number | null; p90: number | null }[]>(
      `SELECT COUNT(*) AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY (props_json->>'ms')::float) AS p50,
              percentile_cont(0.9) WITHIN GROUP (ORDER BY (props_json->>'ms')::float) AS p90
       FROM events WHERE name = 'app:refresh_done' AND props_json->>'ok' = 'true' AND created_at >= $1 AND created_at <= $2`, day, now),
    prisma.$queryRawUnsafe<{ n: bigint; f50: number | null; f90: number | null; t50: number | null; t90: number | null }[]>(
      `SELECT COUNT(*) AS n,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY (props_json->>'first')::float) AS f50,
              percentile_cont(0.9) WITHIN GROUP (ORDER BY (props_json->>'first')::float) AS f90,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY (props_json->>'total')::float) AS t50,
              percentile_cont(0.9) WITHIN GROUP (ORDER BY (props_json->>'total')::float) AS t90
       FROM events WHERE name = 'app:chat_reply' AND COALESCE(props_json->>'brain', 'cloud') = 'cloud' AND created_at >= $1 AND created_at <= $2`, day, now),
    prisma.$queryRawUnsafe<{ signed_up: bigint; ripe: bigint; day14: bigint; invited: bigint }[]>(
      `WITH acts AS (${ACTS_SQL}), c AS (SELECT u.id, u.created_at FROM users u WHERE u.created_at >= $1 AND u.created_at <= $2)
       SELECT COUNT(*) AS signed_up,
              COUNT(*) FILTER (WHERE c.created_at <= $2::timestamp - interval '15 days') AS ripe,
              COUNT(*) FILTER (WHERE c.created_at <= $2::timestamp - interval '15 days' AND (
                EXISTS (SELECT 1 FROM messages m WHERE m.user_id = c.id AND m.role = 'user' AND m.created_at >= c.created_at + interval '13 days' AND m.created_at < c.created_at + interval '15 days')
                OR EXISTS (SELECT 1 FROM acts a WHERE a.user_id = c.id::text AND a.at >= c.created_at + interval '13 days' AND a.at < c.created_at + interval '15 days'))) AS day14,
              COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM invites v WHERE v.inviter_id = c.id AND v.joins > 0)
                OR EXISTS (SELECT 1 FROM users r WHERE r.referred_by_id = c.id)) AS invited
       FROM c`, cohortSince, now),
    prisma.$queryRawUnsafe<{ phones: bigint; newest: string | null; on_newest: bigint }[]>(
      `WITH s AS (SELECT user_id, created_at, props_json->>'update' AS upd FROM events WHERE name = 'app:session_start' AND props_json ? 'update' AND created_at >= $1 AND created_at <= $2),
            latest AS (SELECT DISTINCT ON (user_id) user_id, upd FROM s ORDER BY user_id, created_at DESC),
            newest AS (SELECT upd FROM s WHERE upd NOT IN ('built-in', 'unknown') GROUP BY upd ORDER BY MIN(created_at) DESC LIMIT 1)
       SELECT (SELECT COUNT(*) FROM latest) AS phones, (SELECT upd FROM newest) AS newest,
              (SELECT COUNT(*) FROM latest WHERE upd = (SELECT upd FROM newest)) AS on_newest`, day, now),
  ]);
  const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
  const ms = (v: number | null | undefined) => (v == null ? null : Math.round(v));
  const fam = n(families[0]?.n);
  const ch = chased[0]!;
  const total = n(ch.tasks) + n(ch.debts) + n(ch.doses);
  const fuRow = follow[0]!;
  const ai = freeAi[0]!;
  const cr = crash[0]!;
  const co = cohort[0]!;
  return {
    definitions: {
      weekly_active_circle: "2+ members each did a meaningful action in the circle in 7 days (tasks, shared Daftar, shared book, shared list, dose, gam'eya tick, check-in or RSVP, comment, shared tracker, group split)",
      nobody_chased: `done within ${CHASE_WINDOW_HOURS} h of Zaki's nudge with no person nudging (doses: within ${DOSE_WINDOW_MINUTES} min of the reminder, before the family was told)`,
      follow_up: `Zaki asked and acted on the next turn within ${FOLLOW_UP_WINDOW_MINUTES} min, as a share of turns that acted`,
    },
    weekly_active_circles: n(circles[0]?.n),
    family_circles: fam,
    nobody_chased_7d: { total, tasks: n(ch.tasks), debts: n(ch.debts), doses: n(ch.doses), per_family: fam ? total / fam : null },
    follow_up_7d: { follow_ups: n(fuRow.follow_ups), act_turns: n(fuRow.acts), share: n(fuRow.acts) ? n(fuRow.follow_ups) / n(fuRow.acts) : null },
    free_ai_30d: { cost_usd: Number(ai.cost ?? 0), active_free_users: n(ai.users), per_user_usd: n(ai.users) ? Number(ai.cost ?? 0) / n(ai.users) : null },
    crash_free_7d: { sessions: n(cr.sessions), crashed: n(cr.crashed), share: n(cr.sessions) ? 1 - n(cr.crashed) / n(cr.sessions) : null },
    update_reach_24h: { phones: n(reach[0]?.phones), newest: reach[0]?.newest ?? null, on_newest: n(reach[0]?.on_newest), share: n(reach[0]?.phones) ? n(reach[0]?.on_newest) / n(reach[0]?.phones) : null },
    fresh_data_24h: { refreshes: n(fresh[0]?.n), p50_ms: ms(fresh[0]?.p50), p90_ms: ms(fresh[0]?.p90) },
    phone_reply_24h: { turns: n(phone[0]?.n), first_p50_ms: ms(phone[0]?.f50), first_p90_ms: ms(phone[0]?.f90), total_p50_ms: ms(phone[0]?.t50), total_p90_ms: ms(phone[0]?.t90) },
    cohort: { since: cohortSince.toISOString().slice(0, 10), signed_up: n(co.signed_up), ripe_for_day_14: n(co.ripe), active_day_14: n(co.day14), invited_joined: n(co.invited) },
  };
}
