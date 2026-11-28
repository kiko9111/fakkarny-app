import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { hasTestDb, resetDb, testPrisma } from "../../test/db";
import { featureTouch, funnelByWeek } from "./funnel";

describe.skipIf(!hasTestDb)("funnel and feature touch", () => {
  const prisma = testPrisma();
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());
  const NOW = new Date("2026-11-28T12:00:00Z");
  const D = 86400_000;
  const user = (createdAt: Date) => prisma.user.create({ data: { authId: `install:${randomUUID()}`, createdAt } });

  it("follows each sign-up week from first action to week-2 return", async () => {
    const old = new Date(NOW.getTime() - 20 * D);
    const [a, b] = await Promise.all([user(old), user(new Date(old.getTime() + 3600_000))]);
    await user(new Date(NOW.getTime() - 2 * D));
    // a: a Daftar link to someone not on Zaki, answered; came back on day 9.
    await prisma.daftarEntry.create({ data: { code: "f1", creatorId: a.id, otherName: "خالد", direction: "owed_to_me", amount: 100, respondedAt: new Date(old.getTime() + D) } });
    await prisma.message.create({ data: { userId: a.id, role: "user", text: "x", clientId: "c1", createdAt: new Date(old.getTime() + 9 * D) } });
    // b: a debt note only, and wrote again on day 3 (not week 2).
    await prisma.item.create({ data: { userId: b.id, type: "debt", title: "t" } });
    await prisma.message.create({ data: { userId: b.id, role: "user", text: "x", clientId: "c2", createdAt: new Date(old.getTime() + 3 * D) } });
    const weeks = await funnelByWeek(prisma, NOW);
    const total = weeks.reduce((s, w) => s + w.signups, 0);
    expect(total).toBe(3);
    const oldWeek = weeks.find((w) => w.week2 !== null)!;
    expect(oldWeek).toMatchObject({ signups: 2, first_action: 2, invite: 1, accepted: 1, week2: 1 });
    expect(weeks[0]!.week2).toBeNull();
  });

  it("counts people per feature from screens and events", async () => {
    const [a, b] = await Promise.all([user(NOW), user(NOW)]);
    await prisma.event.createMany({
      data: [
        { userId: a.id, name: "app:screen", propsJson: { route: "/gameya/[id]" }, createdAt: NOW },
        { userId: a.id, name: "app:screen", propsJson: { route: "/money" }, createdAt: NOW },
        { userId: b.id, name: "tracker_logged", propsJson: {}, createdAt: NOW },
        { userId: b.id, name: "app:screen", propsJson: { route: "/gameya" }, createdAt: new Date(NOW.getTime() - 9 * D) },
      ],
    });
    await prisma.message.create({ data: { userId: b.id, role: "user", text: "x", clientId: "c3", createdAt: NOW } });
    const t = await featureTouch(prisma, new Date(NOW.getTime() + 1000));
    expect(t.activeUsers).toBe(2);
    expect(t.shares.find((s) => s.feature === "gameya")).toMatchObject({ users: 1, hidden: false });
    expect(t.shares.find((s) => s.feature === "trackers")?.users).toBe(1);
  });
});
