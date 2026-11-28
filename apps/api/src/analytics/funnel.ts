/**
 * The growth funnel and weekly feature touch (core-loop thread, 2026-11-28). Counts only: never
 * words, names or amounts. Read by /admin and by the feature gate below.
 *
 * Funnel, per sign-up week (from what is already stored, so it also covers people from before):
 * - sign-up: the account was made.
 * - first action: the core loop once: a Daftar entry, a debt note, a task asked of someone (in a
 *   circle or by link), or a split.
 * - invite: something that reaches another person: a circle invite link, a personal invite shared,
 *   a Daftar entry or task link to someone not on Zaki.
 * - invite accepted: someone joined through their circle link or personal code, or answered their
 *   Daftar entry or task link.
 * - week-2 return: wrote to Zaki on day 8 to 14 after signing up (only weeks at least 14 days old).
 */
import { featureOfEvent, featureOfScreen, featureShares, tooNewAt, type FeatureShare, type HideableFeature } from "@fakkarni/shared";
import type { PrismaClient } from "../generated/prisma/client";

export interface FunnelWeek {
  week: string;
  signups: number;
  first_action: number;
  invite: number;
  accepted: number;
  /** null while the week is younger than 14 days. */
  week2: number | null;
}

export async function funnelByWeek(prisma: PrismaClient, now: Date, weeks = 8): Promise<FunnelWeek[]> {
  const since = new Date(now.getTime() - weeks * 7 * 86400_000);
  const rows = await prisma.$queryRaw<{ week: Date; signups: bigint; first_action: bigint; invite: bigint; accepted: bigint; week2: bigint; ripe: bigint }[]>`
    WITH cohort AS (
      SELECT u.id, u.created_at, date_trunc('week', u.created_at) AS week FROM users u WHERE u.created_at >= ${since}
    )
    SELECT c.week,
      COUNT(*) AS signups,
      COUNT(*) FILTER (WHERE
        EXISTS (SELECT 1 FROM daftar_entries d WHERE d.creator_id = c.id)
        OR EXISTS (SELECT 1 FROM items i WHERE i.user_id = c.id AND i.type = 'debt')
        OR EXISTS (SELECT 1 FROM circle_tasks t WHERE t.assigner_id = c.id)
        OR EXISTS (SELECT 1 FROM link_tasks l WHERE l.creator_id = c.id)
        OR EXISTS (SELECT 1 FROM splits s WHERE s.user_id = c.id)
      ) AS first_action,
      COUNT(*) FILTER (WHERE
        EXISTS (SELECT 1 FROM invites v WHERE v.inviter_id = c.id)
        OR EXISTS (SELECT 1 FROM events e WHERE e.user_id = c.id AND e.name IN ('app:invite_shared', 'app:link_task_sent', 'app:list_link_sent'))
        OR EXISTS (SELECT 1 FROM daftar_entries d WHERE d.creator_id = c.id AND d.other_user_id IS NULL)
        OR EXISTS (SELECT 1 FROM link_tasks l WHERE l.creator_id = c.id)
      ) AS invite,
      COUNT(*) FILTER (WHERE
        EXISTS (SELECT 1 FROM invites v WHERE v.inviter_id = c.id AND v.joins > 0)
        OR EXISTS (SELECT 1 FROM users r WHERE r.referred_by_id = c.id)
        OR EXISTS (SELECT 1 FROM daftar_entries d WHERE d.creator_id = c.id AND d.responded_at IS NOT NULL)
        OR EXISTS (SELECT 1 FROM link_tasks l WHERE l.creator_id = c.id AND l.responded_at IS NOT NULL)
      ) AS accepted,
      COUNT(*) FILTER (WHERE c.created_at <= ${now}::timestamp - interval '14 days' AND EXISTS (
        SELECT 1 FROM messages m WHERE m.user_id = c.id AND m.role = 'user'
          AND m.created_at >= c.created_at + interval '7 days' AND m.created_at < c.created_at + interval '14 days'
      )) AS week2,
      COUNT(*) FILTER (WHERE c.created_at <= ${now}::timestamp - interval '14 days') AS ripe
    FROM cohort c GROUP BY c.week ORDER BY c.week DESC`;
  return rows.map((r) => ({
    week: r.week.toISOString().slice(0, 10),
    signups: Number(r.signups),
    first_action: Number(r.first_action),
    invite: Number(r.invite),
    accepted: Number(r.accepted),
    week2: Number(r.ripe) ? Number(r.week2) : null,
  }));
}

/** Weekly active people and how many touched each hideable feature, from the last 7 days. */
export async function featureTouch(prisma: PrismaClient, now: Date): Promise<{ activeUsers: number; shares: FeatureShare[] }> {
  const week = new Date(now.getTime() - 7 * 86400_000);
  const [active, screens, events] = await Promise.all([
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM (
        SELECT user_id FROM messages WHERE role = 'user' AND created_at >= ${week}
        UNION SELECT user_id FROM events WHERE name LIKE 'app:%' AND created_at >= ${week}
      ) a`,
    prisma.$queryRaw<{ route: string; users: string[] }[]>`
      SELECT props_json->>'route' AS route, array_agg(DISTINCT user_id::text) AS users FROM events
      WHERE name = 'app:screen' AND created_at >= ${week} GROUP BY 1`,
    prisma.$queryRaw<{ name: string; users: string[] }[]>`
      SELECT name, array_agg(DISTINCT user_id::text) AS users FROM events
      WHERE created_at >= ${week} AND name <> 'app:screen' AND (name LIKE 'app:%' OR name IN ('tracker_created', 'tracker_logged'))
      GROUP BY 1`,
  ]);
  const who = new Map<HideableFeature, Set<string>>();
  const add = (f: HideableFeature | null, users: string[]) => {
    if (!f) return;
    const s = who.get(f) ?? new Set<string>();
    for (const u of users) s.add(u);
    who.set(f, s);
  };
  for (const r of screens) if (r.route) add(featureOfScreen(r.route), r.users);
  for (const r of events) add(featureOfEvent(r.name), r.users);
  const activeUsers = Number(active[0]?.n ?? 0);
  const touched = Object.fromEntries([...who].map(([f, s]) => [f, s.size]));
  return { activeUsers, shares: featureShares({ activeUsers, touched, tooNew: tooNewAt(now) }) };
}

/**
 * The hidden list every GET /me carries. Kept in the process and worked out again at most once an
 * hour, in the background (a request never waits for it). FEATURE_HIDING=0 turns hiding off.
 */
const GATE_MS = 3600_000;
let hidden: HideableFeature[] = [];
let checkedAt = 0;
let running = false;

export const currentHiddenFeatures = (): HideableFeature[] => (process.env["FEATURE_HIDING"] === "0" ? [] : hidden);

export function refreshFeatureGate(prisma: PrismaClient, now = new Date()): void {
  if (running || now.getTime() - checkedAt < GATE_MS) return;
  running = true;
  checkedAt = now.getTime();
  featureTouch(prisma, now)
    .then((t) => {
      hidden = t.shares.filter((s) => s.hidden).map((s) => s.feature);
    })
    .catch(() => {})
    .finally(() => {
      running = false;
    });
}

/** Tests only. */
export function resetFeatureGate(to: HideableFeature[] = []) {
  hidden = to;
  checkedAt = 0;
  running = false;
}
