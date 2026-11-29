import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hasTestDb, resetDb, testPrisma } from "../../test/db";
import { launchTargets } from "./targets";

/** Dry run of every launch target with test accounts (weekly must-have brief, step zero). */
describe.skipIf(!hasTestDb)("launch targets", () => {
  const prisma = testPrisma();
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());
  const NOW = new Date("2026-11-29T12:00:00Z");
  const H = 3600_000;
  const D = 24 * H;
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const user = (createdAt = ago(30 * D), data: Record<string, unknown> = {}) =>
    prisma.user.create({ data: { authId: `install:${randomUUID()}`, createdAt, ...data } });

  async function family() {
    const [mom, dad, teen] = await Promise.all([user(), user(), user()]);
    const circle = await prisma.circle.create({ data: { kind: "family", name: "بيتنا", createdById: mom.id } });
    await prisma.circleMember.createMany({
      data: [mom, dad, teen].map((u, i) => ({ circleId: circle.id, userId: u.id, role: i === 0 ? "owner" : "member" })),
    });
    return { mom, dad, teen, circle };
  }

  it("counts a circle as weekly active only when two members acted in it", async () => {
    const a = await family();
    const b = await family();
    // a: mom asks the teen, the teen accepts: two members.
    await prisma.circleTask.create({ data: { circleId: a.circle.id, assignerId: a.mom.id, assigneeId: a.teen.id, title: "t", createdAt: ago(2 * D), respondedAt: ago(D) } });
    // b: only mom acted, and the teen's answer is 9 days old.
    await prisma.circleTask.create({ data: { circleId: b.circle.id, assignerId: b.mom.id, assigneeId: b.teen.id, title: "t", createdAt: ago(D), respondedAt: ago(9 * D) } });
    const t = await launchTargets(prisma, NOW, ago(30 * D));
    expect(t.weekly_active_circles).toBe(1);
    expect(t.family_circles).toBe(2);
  });

  it("counts things done after Zaki's nudge with nobody chasing", async () => {
    const { mom, teen, circle } = await family();
    // 1. A plan done 2 h after Zaki's reminder: counts.
    const plan = await prisma.item.create({ data: { userId: mom.id, type: "reminder", title: "x", status: "done", doneAt: ago(2 * H) } });
    await prisma.message.create({ data: { userId: mom.id, role: "friend", text: "x", clientId: `reminder:${plan.id}:${ago(4 * H).toISOString()}`, createdAt: ago(4 * H) } });
    // 2. A task done after Zaki's reminder, but the asker nudged in between: does not count.
    const item = await prisma.item.create({ data: { userId: teen.id, type: "task", title: "x", status: "done", doneAt: ago(2 * H) } });
    await prisma.message.create({ data: { userId: teen.id, role: "friend", text: "x", clientId: `reminder:${item.id}:1`, createdAt: ago(5 * H) } });
    await prisma.circleTask.create({ data: { circleId: circle.id, assignerId: mom.id, assigneeId: teen.id, title: "x", itemId: item.id, status: "done", lastNudgeAt: ago(3 * H) } });
    // 3. A plan done with no Zaki message at all: does not count.
    await prisma.item.create({ data: { userId: mom.id, type: "task", title: "y", status: "done", doneAt: ago(H) } });
    // 4. A debt closed a day and a half after Zaki's check: outside the window.
    const debt = await prisma.item.create({ data: { userId: mom.id, type: "debt", title: "d", status: "done", doneAt: ago(H) } });
    await prisma.message.create({ data: { userId: mom.id, role: "friend", text: "x", clientId: `status:item:${debt.id}:1`, createdAt: ago(37 * H) } });
    // 5. A Daftar entry settled after Zaki's chase card: counts.
    const entry = await prisma.daftarEntry.create({ data: { code: "t1", creatorId: mom.id, otherName: "خالد", direction: "owed_to_me", amount: 100, status: "settled", settledAt: ago(H) } });
    await prisma.message.create({ data: { userId: mom.id, role: "friend", text: "x", clientId: `chase:daftar:${entry.id}:1`, createdAt: ago(10 * H) } });
    // 6. Doses: one taken 30 min after the reminder (counts), one after the family was told (does not).
    const med = await prisma.careMed.create({ data: { circleId: circle.id, personName: "ماما", name: "m", times: ["09:00", "21:00"], timeZone: "Africa/Cairo" } });
    await prisma.careDose.create({ data: { medId: med.id, dueAt: ago(5 * H), status: "taken", byUserId: mom.id, remindedAt: ago(5 * H), markedAt: ago(4.5 * H) } });
    await prisma.careDose.create({ data: { medId: med.id, dueAt: ago(17 * H), status: "taken", byUserId: mom.id, remindedAt: ago(17 * H), alertedAt: ago(16 * H), markedAt: ago(15.5 * H) } });
    const t = await launchTargets(prisma, NOW, ago(30 * D));
    expect(t.nobody_chased_7d).toEqual({ total: 3, tasks: 1, debts: 1, doses: 1, per_family: 3 });
  });

  it("reads the follow-up rate, free AI cost, crash-free share, refresh and reply times", async () => {
    const [a, b] = await Promise.all([user(ago(30 * D), { lastUserMessageAt: ago(D) }), user(ago(30 * D), { lastUserMessageAt: ago(D), bonusProUntil: ago(-D) })]);
    const ev = (userId: string, name: string, propsJson: object, at: Date) => ({ userId, name, propsJson, createdAt: at });
    await prisma.event.createMany({
      data: [
        // a asked "when?", then acted 2 min later: one follow-up of three acting turns.
        ev(a.id, "chat_intent", { intent: "talk", q: "1" }, ago(3 * H)),
        ev(a.id, "chat_intent", { intent: "act" }, ago(3 * H - 2 * 60_000)),
        ev(a.id, "chat_intent", { intent: "act" }, ago(2 * H)),
        ev(a.id, "chat_intent", { intent: "talk", q: "1" }, ago(H)),
        ev(a.id, "chat_intent", { intent: "act" }, ago(H - 30 * 60_000)), // 30 min later: not a follow-up
        ev(a.id, "ai_call", { cost_usd: 0.01 }, ago(D)),
        ev(b.id, "ai_call", { cost_usd: 0.5 }, ago(D)), // Pro: not counted
        ev(a.id, "app:session_start", { crashed_last: false, update: "aaaa1111" }, ago(D - H)),
        ev(a.id, "app:session_start", { crashed_last: true, update: "bbbb2222" }, ago(H)),
        ev(b.id, "app:session_start", { update: "aaaa1111" }, ago(2 * H)),
        ev(a.id, "app:refresh_done", { ms: 300, ok: true }, ago(H)),
        ev(a.id, "app:refresh_done", { ms: 9000, ok: false }, ago(H)),
        ev(a.id, "app:chat_reply", { first: 800, total: 1500, brain: "cloud" }, ago(H)),
        ev(a.id, "app:chat_reply", { first: 5000, total: 9000, brain: "phone" }, ago(H)),
      ],
    });
    const t = await launchTargets(prisma, NOW, ago(30 * D));
    expect(t.follow_up_7d).toEqual({ follow_ups: 1, act_turns: 3, share: 1 / 3 });
    expect(t.free_ai_30d.active_free_users).toBe(1);
    expect(t.free_ai_30d.per_user_usd).toBeCloseTo(0.01);
    expect(t.crash_free_7d).toMatchObject({ sessions: 3, crashed: 1 });
    expect(t.crash_free_7d.share).toBeCloseTo(2 / 3);
    // b is still on the older update.
    expect(t.update_reach_24h).toEqual({ phones: 2, newest: "bbbb2222", on_newest: 1, share: 0.5 });
    expect(t.fresh_data_24h).toEqual({ refreshes: 1, p50_ms: 300, p90_ms: 300 });
    expect(t.phone_reply_24h).toMatchObject({ turns: 1, first_p50_ms: 800, total_p90_ms: 1500 });
  });

  it("follows the closed-test cohort: day 14 and invites that joined", async () => {
    const since = ago(20 * D);
    const [early, late, inviter, before] = await Promise.all([user(ago(18 * D)), user(ago(5 * D)), user(ago(17 * D)), user(ago(40 * D))]);
    // early wrote on day 14; inviter did not but their invite was used; late is too new for day 14.
    await prisma.message.create({ data: { userId: early.id, role: "user", text: "x", clientId: "c1", createdAt: ago(4 * D - H) } });
    const circle = await prisma.circle.create({ data: { kind: "family", name: "x", createdById: inviter.id } });
    await prisma.invite.create({ data: { code: "inv1", circleId: circle.id, inviterId: inviter.id, expiresAt: ago(-D), joins: 1 } });
    await prisma.user.update({ where: { id: late.id }, data: { referredById: early.id } });
    void before;
    const t = await launchTargets(prisma, NOW, since);
    expect(t.cohort).toEqual({ since: since.toISOString().slice(0, 10), signed_up: 3, ripe_for_day_14: 2, active_day_14: 1, invited_joined: 2 });
  });
});
