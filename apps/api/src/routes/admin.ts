import { launchTargets } from "../analytics/targets";
import { timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "../generated/prisma/client";
import type { Metrics } from "../observability/metrics";
import { featureTouch, funnelByWeek } from "../analytics/funnel";
import { HIDE_BELOW_SHARE, MIN_WEEKLY_USERS_TO_HIDE } from "@fakkarni/shared";

/**
 * FR-15 admin dashboard: users, subscriptions, error rate, AI cost per user.
 * Password-protected (HTTP Basic, user "admin") and shows NO chat content — only counts,
 * plans and costs. Users are identified by a short id prefix.
 */
export interface AdminOptions {
  prisma: PrismaClient;
  password?: string;
  metrics: Metrics;
  now?: () => Date;
}

const eq = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function adminStats(prisma: PrismaClient, metrics: Metrics, now: Date, cohortSince = new Date(now.getTime() - 30 * 86400_000)) {
  const day = new Date(now.getTime() - 86400_000);
  const week = new Date(now.getTime() - 7 * 86400_000);
  const month = new Date(now.getTime() - 30 * 86400_000);
  const [users, newUsers7d, active1d, active7d, plans, msgs1d, crisis7d] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: week } } }),
    prisma.user.count({ where: { lastUserMessageAt: { gte: day } } }),
    prisma.user.count({ where: { lastUserMessageAt: { gte: week } } }),
    prisma.user.groupBy({ by: ["plan"], _count: { _all: true } }),
    prisma.message.count({ where: { role: "user", createdAt: { gte: day } } }),
    prisma.event.count({ where: { name: "crisis_flag", createdAt: { gte: week } } }),
  ]);
  const costRows = await prisma.$queryRaw<{ user_id: string; cost: number; calls: bigint }[]>`
    SELECT user_id::text AS user_id, COALESCE(SUM((props_json->>'cost_usd')::float), 0) AS cost, COUNT(*) AS calls
    FROM events WHERE name = 'ai_call' AND created_at >= ${month}
    GROUP BY user_id ORDER BY cost DESC`;
  // Every launch target in kareem's brief (analytics/targets.ts holds the definitions).
  const targets = await launchTargets(prisma, now, cohortSince);
  const [invites] = await prisma.$queryRaw<{ created: bigint; web_confirms: bigint | null }[]>`
    SELECT COUNT(*) AS created, SUM(web_confirms) AS web_confirms FROM invites WHERE created_at >= ${week}`;
  const funnel = await prisma.$queryRaw<{ name: string; n: bigint; users: bigint }[]>`
    SELECT name, COUNT(*) AS n, COUNT(DISTINCT user_id) AS users FROM events
    WHERE created_at >= ${week} AND (name LIKE 'app:%' OR name IN ('chat_intent', 'referral_reward', 'referral_welcome'))
    GROUP BY name ORDER BY n DESC LIMIT 40`;
  // Reply speed (ms, numbers only): the server's own time per turn, and what the phone saw.
  // `first`: on turns whose reply went out while it was written, how long until its first words.
  const speed = await prisma.$queryRaw<{ src: string; n: bigint; p50: number | null; p90: number | null; model_p50: number | null; first_p50: number | null; streamed: bigint }[]>`
    SELECT CASE WHEN name = 'chat_timing' THEN 'server ' || COALESCE(props_json->>'brain', 'cloud') || ' pass ' || COALESCE(props_json->>'pass', '1')
                ELSE 'phone ' || COALESCE(props_json->>'brain', 'cloud') END AS src,
           COUNT(*) AS n,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY (props_json->>'total')::float) AS p50,
           percentile_cont(0.9) WITHIN GROUP (ORDER BY (props_json->>'total')::float) AS p90,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY ((props_json->>'model')::float - COALESCE((props_json->>'context')::float, 0))) AS model_p50,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY (props_json->>'first')::float) AS first_p50,
           COUNT(props_json->>'first') AS streamed
    FROM events WHERE created_at >= ${day} AND name IN ('chat_timing', 'app:chat_reply')
    GROUP BY 1 ORDER BY 1`;
  const aiErrors = await prisma.$queryRaw<{ kind: string; n: bigint }[]>`
    SELECT COALESCE(props_json->>'kind', '?') AS kind, COUNT(*) AS n FROM events
    WHERE created_at >= ${day} AND name = 'ai_error' GROUP BY 1 ORDER BY 2 DESC`;
  // How the model's chat turns were read: while written ("eager" word by word, "plain" the
  // reply in one piece ahead of the rest), or whole; and the streamed tries that were lost on
  // the way and why.
  const streams = await prisma.$queryRaw<{ how: string; lost: string; n: bigint }[]>`
    SELECT COALESCE(props_json->>'stream', 'whole') AS how, COALESCE(props_json->>'stream_lost', '') AS lost, COUNT(*) AS n FROM events
    WHERE created_at >= ${day} AND name = 'ai_call' AND props_json->>'purpose' IN ('chat', 'chat_free') GROUP BY 1, 2 ORDER BY 3 DESC`;
  // The core loop: the funnel per sign-up week, which features people touch, and whether
  // follow-ups to people without the app get answered (within 3 days of being sent).
  const [funnel8w, features, [chase]] = await Promise.all([
    funnelByWeek(prisma, now),
    featureTouch(prisma, now),
    prisma.$queryRaw<{ sent: bigint; answered: bigint }[]>`
      SELECT COUNT(*) AS sent, COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM daftar_entries d WHERE m.client_id LIKE 'chase:daftar:' || d.id::text || ':%'
          AND d.responded_at > m.created_at AND d.responded_at < m.created_at + interval '3 days'
      ) OR EXISTS (
        SELECT 1 FROM link_tasks l WHERE m.client_id LIKE 'chase:linktask:' || l.id::text || ':%'
          AND ((l.responded_at > m.created_at AND l.responded_at < m.created_at + interval '3 days') OR (l.done_at > m.created_at AND l.done_at < m.created_at + interval '3 days'))
      )) AS answered
      FROM messages m WHERE m.role = 'friend' AND m.client_id LIKE 'chase:%' AND m.created_at >= ${month}`,
  ]);
  const planCount = Object.fromEntries(plans.map((p) => [p.plan, p._count._all])) as Record<string, number>;
  const paying = (planCount["monthly"] ?? 0) + (planCount["yearly"] ?? 0);
  const everSubscribed = paying + (planCount["trial"] ?? 0) + (planCount["expired"] ?? 0);
  const totalCost = costRows.reduce((s, r) => s + Number(r.cost), 0);
  return {
    generated_at: now.toISOString(),
    users: { total: users, new_7d: newUsers7d, active_1d: active1d, active_7d: active7d },
    plans: {
      none: planCount["none"] ?? 0,
      trial: planCount["trial"] ?? 0,
      monthly: planCount["monthly"] ?? 0,
      yearly: planCount["yearly"] ?? 0,
      expired: planCount["expired"] ?? 0,
    },
    conversion: { paying, ever_subscribed: everSubscribed, paid_share_of_subscribed: everSubscribed ? paying / everSubscribed : 0 },
    messages_1d: msgs1d,
    crisis_flags_7d: crisis7d,
    ai_cost_30d: {
      total_usd: totalCost,
      per_active_user_usd: costRows.length ? totalCost / costRows.length : 0,
      per_paying_user_usd: paying ? totalCost / paying : 0,
      target_per_paying_user_usd: 1.5,
      top_users: costRows.slice(0, 10).map((r) => ({ user: r.user_id.slice(0, 8), cost_usd: Number(r.cost), calls: Number(r.calls) })),
    },
    errors_24h: metrics.summary(),
    reply_speed_24h: speed.map((r) => ({
      source: r.src,
      turns: Number(r.n),
      p50_ms: Math.round(r.p50 ?? 0),
      p90_ms: Math.round(r.p90 ?? 0),
      model_p50_ms: Math.round(r.model_p50 ?? 0),
      // Turns whose words went out while they were written, and how soon the first ones did.
      streamed_turns: Number(r.streamed),
      first_words_p50_ms: Math.round(r.first_p50 ?? 0),
    })),
    ai_errors_24h: aiErrors.map((r) => ({ kind: r.kind, count: Number(r.n) })),
    reply_streams_24h: streams.map((r) => ({ read: r.how, lost: r.lost || null, count: Number(r.n) })),
    targets,
    funnel_by_week: funnel8w,
    features_7d: { active_users: features.activeUsers, min_users_to_hide: MIN_WEEKLY_USERS_TO_HIDE, hide_below: HIDE_BELOW_SHARE, shares: features.shares },
    chase_30d: { sent: Number(chase?.sent ?? 0), answered_in_3_days: Number(chase?.answered ?? 0) },
    growth_7d: {
      active_circles: targets.weekly_active_circles,
      invites_created: Number(invites?.created ?? 0),
      invite_web_confirms: Number(invites?.web_confirms ?? 0),
      events: funnel.map((r) => ({ name: r.name, count: Number(r.n), users: Number(r.users) })),
    },
  };
}

type Stats = Awaited<ReturnType<typeof adminStats>>;

function page(s: Stats): string {
  const usd = (n: number) => `$${n.toFixed(4)}`;
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const share = (k: number, n: number) => (n ? pct(k / n) : "–");
  const row = (k: string, v: string | number, cls = "") => `<tr><th>${k}</th><td class="${cls}">${v}</td></tr>`;
  const c = s.ai_cost_30d;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zaki admin</title>
<style>body{font-family:system-ui,sans-serif;margin:24px auto;max-width:860px;padding:0 16px;color:#1f1a17;background:#fffbf5}h1{font-size:22px}h2{font-size:15px;color:#6b625b;margin-top:28px}table{border-collapse:collapse;width:100%;background:#fff}th,td{padding:8px 10px;border-bottom:1px solid #eee;text-align:left}th{font-weight:500;color:#6b625b;width:55%}.warn{color:#b3261e;font-weight:600}</style></head><body>
<h1>Zaki admin</h1><p>No chat content is shown here. Generated ${s.generated_at}.</p>
${targetsTable(s.targets)}
<h2>Users</h2><table>${row("Total", s.users.total)}${row("New (7 days)", s.users.new_7d)}${row("Active (24 h)", s.users.active_1d)}${row("Active (7 days)", s.users.active_7d)}${row("User messages (24 h)", s.messages_1d)}</table>
<h2>Growth (7 days)</h2><table>${row("Weekly active circles (north star)", s.growth_7d.active_circles)}${row("Invite links made", s.growth_7d.invites_created)}${row("Invite web confirms", s.growth_7d.invite_web_confirms)}</table>
<h2>Funnel by sign-up week</h2><table><tr><th>Week</th><td>Sign-up · first action · invite · accepted · week-2 return</td></tr>${s.funnel_by_week.map((w) => row(w.week, `${w.signups} · ${w.first_action} (${share(w.first_action, w.signups)}) · ${w.invite} (${share(w.invite, w.signups)}) · ${w.accepted} (${share(w.accepted, w.signups)}) · ${w.week2 === null ? "too early" : `${w.week2} (${share(w.week2, w.signups)})`}`)).join("") || row("No sign-ups yet", "")}</table>
<h2>Features touched (7 days, ${s.features_7d.active_users} active people; nothing hides under ${s.features_7d.min_users_to_hide})</h2><table>${s.features_7d.shares.map((f) => row(f.feature, `${f.users} (${pct(f.share)})${f.hidden ? " · hidden" : ""}`, f.hidden ? "warn" : "")).join("")}</table>
<h2>Follow-ups to people without the app (30 days)</h2><table>${row("Sent", s.chase_30d.sent)}${row("Answered within 3 days", `${s.chase_30d.answered_in_3_days} (${share(s.chase_30d.answered_in_3_days, s.chase_30d.sent)})`)}</table>
<h2>Events (7 days: count / people)</h2><table>${s.growth_7d.events.map((e) => row(e.name.replace(/[<>&]/g, ""), `${e.count} / ${e.users}`)).join("")}</table>
<h2>Subscriptions</h2><table>${row("No plan yet", s.plans.none)}${row("Trial", s.plans.trial)}${row("Monthly", s.plans.monthly)}${row("Yearly", s.plans.yearly)}${row("Expired", s.plans.expired)}${row("Paying share of ever-subscribed", pct(s.conversion.paid_share_of_subscribed))}</table>
<h2>AI cost (30 days)</h2><table>${row("Total", usd(c.total_usd))}${row("Per active user", usd(c.per_active_user_usd))}${row("Per paying user (target under $1.50)", usd(c.per_paying_user_usd), c.per_paying_user_usd > c.target_per_paying_user_usd ? "warn" : "")}
${c.top_users.map((u) => row(`User ${u.user}…`, `${usd(u.cost_usd)} · ${u.calls} calls`)).join("")}</table>
<h2>Reply speed (24 h: median / slowest 10%)</h2><table>${s.reply_speed_24h.map((r) => row(r.source.replace(/[<>&]/g, ""), `${(r.p50_ms / 1000).toFixed(1)} s / ${(r.p90_ms / 1000).toFixed(1)} s · ${r.turns} turns${r.source.startsWith("server") ? ` · model ${(r.model_p50_ms / 1000).toFixed(1)} s` : ""}${r.streamed_turns ? ` · first words ${(r.first_words_p50_ms / 1000).toFixed(1)} s on ${r.streamed_turns}` : ""}`, r.p50_ms > 8000 ? "warn" : "")).join("") || row("No turns yet", "")}</table>
<h2>How replies were read from the model (24 h)</h2><table>${s.reply_streams_24h.map((r) => row(`${r.read === "whole" ? "In one piece" : `While written (${r.read.replace(/[<>&]/g, "")})`}${r.lost ? `, after a stream was lost (${r.lost.replace(/[<>&]/g, "")})` : ""}`, r.count, r.lost ? "warn" : "")).join("") || row("No turns yet", 0)}</table>
<h2>Model failures (24 h)</h2><table>${s.ai_errors_24h.map((e) => row(e.kind.replace(/[<>&]/g, ""), e.count, "warn")).join("") || row("None", 0)}</table>
<h2>Health (24 h)</h2><table>${row("Requests", s.errors_24h.requests)}${row("5xx errors", s.errors_24h.errors)}${row("Error rate", pct(s.errors_24h.errorRate), s.errors_24h.errorRate > 0.01 ? "warn" : "")}${row("Crisis flags (7 days, safety review only)", s.crisis_flags_7d)}</table>
</body></html>`;
}

/** Launch targets (brief of 2026-11-29): now against the target, red while it is missed. */
function targetsTable(t: Stats["targets"]): string {
  const pct = (n: number | null) => (n === null ? "no data yet" : `${(n * 100).toFixed(1)}%`);
  const sec = (ms: number | null) => (ms === null ? "no data yet" : `${(ms / 1000).toFixed(2)} s`);
  const row = (k: string, now: string, target: string, miss: boolean | null) => `<tr><th>${k}</th><td class="${miss ? "warn" : ""}">${now}</td><td>${target}</td></tr>`;
  const c = t.cohort;
  const ch = t.nobody_chased_7d;
  return `<h2>Launch targets (now · target)</h2><table>
${row("Weekly active circles (north star)", String(t.weekly_active_circles), "≥ 10 by end of closed test", t.weekly_active_circles < 10)}
${row(`Things nobody had to chase, 7 days (${t.family_circles} family circles)`, `${ch.total} (tasks ${ch.tasks}, debts ${ch.debts}, doses ${ch.doses}) · ${ch.per_family === null ? "no families yet" : `${ch.per_family.toFixed(1)} per family`}`, "≥ 10 per family per week", ch.per_family === null ? null : ch.per_family < 10)}
${row("Turns needing a follow-up question, 7 days", `${pct(t.follow_up_7d.share)} (${t.follow_up_7d.follow_ups} of ${t.follow_up_7d.act_turns})`, "< 10%", t.follow_up_7d.share === null ? null : t.follow_up_7d.share >= 0.1)}
${row("AI reply on phones (cloud), first words p50 / p90, 24 h", `${sec(t.phone_reply_24h.first_p50_ms)} / ${sec(t.phone_reply_24h.first_p90_ms)} · ${t.phone_reply_24h.turns} turns`, "< 1 s", t.phone_reply_24h.first_p90_ms === null ? null : t.phone_reply_24h.first_p90_ms >= 1000)}
${row("AI reply on phones (cloud), whole p50 / p90, 24 h", `${sec(t.phone_reply_24h.total_p50_ms)} / ${sec(t.phone_reply_24h.total_p90_ms)}`, "< 2 s at p90", t.phone_reply_24h.total_p90_ms === null ? null : t.phone_reply_24h.total_p90_ms >= 2000)}
${row("Fresh data for every tab (one request) p50 / p90, 24 h", `${sec(t.fresh_data_24h.p50_ms)} / ${sec(t.fresh_data_24h.p90_ms)} · ${t.fresh_data_24h.refreshes} refreshes`, "< 0.5 s", t.fresh_data_24h.p90_ms === null ? null : t.fresh_data_24h.p90_ms >= 500)}
${row("Crash-free sessions, 7 days", `${pct(t.crash_free_7d.share)} (${t.crash_free_7d.crashed} of ${t.crash_free_7d.sessions} starts came after a crash)`, "≥ 99.5%", t.crash_free_7d.share === null ? null : t.crash_free_7d.share < 0.995)}
${row("Phones on the newest update, 24 h", `${t.update_reach_24h.on_newest} of ${t.update_reach_24h.phones} (${t.update_reach_24h.newest ?? "none yet"})`, "≥ 95% within a day of an update", t.update_reach_24h.share === null ? null : t.update_reach_24h.share < 0.95)}
${row("Free AI cost per active user per month", `${t.free_ai_30d.per_user_usd === null ? "no data yet" : `$${t.free_ai_30d.per_user_usd.toFixed(4)}`} (${t.free_ai_30d.active_free_users} people)`, "≤ $0.05", t.free_ai_30d.per_user_usd === null ? null : t.free_ai_30d.per_user_usd > 0.05)}
${row(`Signed up since ${c.since}: active on day 14`, `${c.active_day_14} of ${c.ripe_for_day_14} old enough (${c.signed_up} signed up)`, "≥ 9 of 12 testers", null)}
${row(`Signed up since ${c.since}: invited someone who joined`, String(c.invited_joined), "≥ 6 of 12 testers", null)}
</table><p style="color:#6b625b;font-size:13px">${Object.values(t.definitions).join(" · ").replace(/[<>&]/g, "")}. Cohort start: add ?since=YYYY-MM-DD.</p>`;
}

export const adminRoutes: FastifyPluginAsync<AdminOptions> = async (app, opts) => {
  const guard = async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization ?? "";
    const given = h.startsWith("Basic ") ? Buffer.from(h.slice(6), "base64").toString() : "";
    if (!opts.password || !eq(given, `admin:${opts.password}`)) {
      return reply.code(401).header("www-authenticate", 'Basic realm="fakkarni-admin"').send({ error: "unauthorized" });
    }
  };
  app.addHook("preHandler", guard);
  const since = (req: FastifyRequest) => {
    const q = (req.query as { since?: string } | undefined)?.since;
    return q && /^\d{4}-\d{2}-\d{2}$/.test(q) && !Number.isNaN(Date.parse(q)) ? new Date(`${q}T00:00:00Z`) : undefined;
  };
  app.get("/admin/stats", async (req) => adminStats(opts.prisma, opts.metrics, opts.now?.() ?? new Date(), since(req)));
  app.get("/admin", async (req, reply) => {
    const stats = await adminStats(opts.prisma, opts.metrics, opts.now?.() ?? new Date(), since(req));
    return reply.type("text/html; charset=utf-8").header("cache-control", "no-store").send(page(stats));
  });
};
