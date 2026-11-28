import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { INSTALL_ID_HEADER } from "@fakkarni/shared";
import { buildApp } from "../app";
import type { FriendModel } from "../ai/model";
import { localToUtc } from "../lib/time";
import { hasTestDb, resetDb, testPrisma } from "../../test/db";
import type { PushMessage, PushSender } from "./push";
import { runTick, sendChase, TICK_BATCH, TICK_BUDGET_MS, zakiSentToday } from "./tick";

const usage = { input_tokens: 50, output_tokens: 15, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const at = (local: string) => localToUtc(local, "Africa/Cairo");

describe.skipIf(!hasTestDb)("proactive tick", () => {
  const prisma = testPrisma();
  const pushed: PushMessage[][] = [];
  const push: PushSender = async (msgs) => {
    pushed.push(msgs);
    return { sent: msgs.length, invalidTokens: msgs.filter((m) => m.to === "ExponentPushToken[dead]").map((m) => m.to) };
  };
  const prompts: string[] = [];
  const model: FriendModel = {
    respond: async () => ({ ok: false, reason: "invalid_output", usage }),
    complete: async ({ prompt }) => (prompts.push(prompt), { text: "Sabah el fol ☀️ Did Omar's school bus guy text you yet?", usage }),
  };

  beforeEach(async () => {
    pushed.length = 0;
    prompts.length = 0;
    await resetDb(prisma);
  });
  afterAll(() => prisma.$disconnect());

  async function makeUser(over: Record<string, unknown> = {}) {
    return prisma.user.create({
      data: { authId: `install:${randomUUID()}`, timezone: "Africa/Cairo", lastActiveAt: at("2026-11-18T20:00"), ...over },
    });
  }

  it("follows up an unanswered Daftar link once, with the WhatsApp text ready, and stops once it is answered", async () => {
    const user = await makeUser();
    const entry = await prisma.daftarEntry.create({ data: { code: "chase1", creatorId: user.id, otherName: "خالد", direction: "owed_to_me", amount: 500, createdAt: at("2026-11-23T09:00") } });
    const deps = { prisma, model, push, publicUrl: "https://zaki.example" };
    expect(await sendChase(deps, user, at("2026-11-24T14:00"))).toBe(true);
    const msg = await prisma.message.findFirstOrThrow({ where: { userId: user.id, clientId: { startsWith: "chase:" } } });
    expect(msg).toMatchObject({ kind: "followup", clientId: `chase:daftar:${entry.id}:p1` });
    expect(msg.text).toContain("خالد");
    const card = (msg.actionsJson as { route: string; status: string }[])[0]!;
    expect(card.status).toBe("done");
    expect(card.route.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(card.route)).toContain("https://zaki.example/d/chase1");
    // Not again the same day, nor the same step later.
    expect(await sendChase(deps, user, at("2026-11-24T18:00"))).toBe(false);
    expect(await sendChase(deps, user, at("2026-11-25T14:00"))).toBe(false);
    // Answered: nothing more.
    await prisma.daftarEntry.update({ where: { id: entry.id }, data: { status: "disputed" } });
    expect(await sendChase(deps, user, at("2026-11-27T16:00"))).toBe(false);
    expect(await prisma.message.count({ where: { userId: user.id } })).toBe(1);
  });

  it("sends the good-morning message at wake time, stored in chat and pushed", async () => {
    const user = await makeUser();
    await prisma.device.create({ data: { userId: user.id, platform: "ios", pushToken: "ExponentPushToken[abc]" } });
    await prisma.item.create({ data: { userId: user.id, type: "task", title: "Omar's school bus payment", dueAt: at("2026-11-19T09:00") } });

    expect(await runTick({ prisma, model, push }, at("2026-11-19T07:02"))).toBe(1);
    const msg = await prisma.message.findFirstOrThrow({ where: { userId: user.id } });
    expect(msg).toMatchObject({ role: "friend", kind: "morning" });
    expect(prompts[0]).toContain("Omar's school bus payment");
    expect(pushed[0]![0]).toMatchObject({ to: "ExponentPushToken[abc]", data: { type: "message", kind: "morning" } });

    // Once per day.
    expect(await runTick({ prisma, model, push }, at("2026-11-19T07:10"))).toBe(0);
  });

  it("stops Zaki's own messages at 5 a day, counting a multi-bubble send once", async () => {
    const user = await makeUser();
    const earlier = (h: number) => at(`2026-11-19T0${h}:00`);
    await prisma.message.createMany({
      data: [
        { userId: user.id, role: "friend", kind: "checkin", text: "a", clientId: "proactive:checkin:x:0", createdAt: earlier(1) },
        { userId: user.id, role: "friend", kind: "checkin", text: "b", clientId: "proactive:checkin:x:1", createdAt: earlier(1) },
        { userId: user.id, role: "friend", kind: "followup", text: "c", clientId: "status:item:1:x", createdAt: earlier(2) },
        { userId: user.id, role: "friend", kind: "followup", text: "d", clientId: "status:item:2:x", createdAt: earlier(3) },
        { userId: user.id, role: "friend", kind: "reminder", text: "e", clientId: "reminder:1:x", createdAt: earlier(4) },
        { userId: user.id, role: "friend", kind: "followup", text: "f", clientId: "status:item:3:x", createdAt: earlier(5) },
      ],
    });
    expect(await zakiSentToday(prisma, user, at("2026-11-19T07:02"))).toBe(4);
    expect(await runTick({ prisma, model, push }, at("2026-11-19T07:02"))).toBe(1);
    await prisma.message.create({ data: { userId: user.id, role: "friend", kind: "followup", text: "g", clientId: "status:item:4:x", createdAt: at("2026-11-19T07:03") } });
    expect(await zakiSentToday(prisma, user, at("2026-11-19T07:04"))).toBe(6);
    // Next day the budget starts over.
    expect(await zakiSentToday(prisma, user, at("2026-11-20T07:00"))).toBe(0);
  });

  it("falls back to a template when the AI fails, and clears dead push tokens", async () => {
    const user = await makeUser();
    await prisma.device.create({ data: { userId: user.id, platform: "android", pushToken: "ExponentPushToken[dead]" } });
    const broken: FriendModel = { ...model, complete: async () => { throw new Error("down"); } };
    await runTick({ prisma, model: broken, push }, at("2026-11-19T07:00"));
    expect((await prisma.message.findFirstOrThrow()).text).toContain("إيه الخطة النهارده"); // default language is Egyptian Arabic
    expect((await prisma.device.findFirstOrThrow()).pushToken).toBeNull();
  });

  it("writes a due reminder into the chat once, without a push, and again only if it is moved", async () => {
    // Mid-morning with nothing else due, so only the reminder is written.
    const user = await makeUser({ lastMorningAt: at("2026-11-22T07:00"), lastCheckinAt: at("2026-11-22T09:30") });
    await prisma.device.create({ data: { userId: user.id, platform: "android", pushToken: "ExponentPushToken[ok]" } });
    const item = await prisma.item.create({
      data: { userId: user.id, type: "reminder", title: "أكلم محمد", nudge: "فاضي دلوقتي تكلم أخوك محمد؟", dueAt: at("2026-11-22T10:30"), remindAt: at("2026-11-22T10:30") },
    });
    await prisma.item.create({ data: { userId: user.id, type: "reminder", title: "Later", remindAt: at("2026-11-22T15:00") } });
    await prisma.item.create({ data: { userId: user.id, type: "reminder", title: "Done", status: "done", remindAt: at("2026-11-22T10:00") } });

    await runTick({ prisma, model, push }, at("2026-11-22T10:29"));
    expect(await prisma.message.count({ where: { kind: "reminder" } })).toBe(0);

    await runTick({ prisma, model, push }, at("2026-11-22T10:30"));
    await runTick({ prisma, model, push }, at("2026-11-22T10:31"));
    const posted = await prisma.message.findMany({ where: { kind: "reminder" } });
    expect(posted.map((m) => m.text)).toEqual(["فاضي دلوقتي تكلم أخوك محمد؟"]);
    expect(posted[0]!.role).toBe("friend");
    expect(pushed).toHaveLength(0); // the phone's local notification already fired

    await prisma.item.update({ where: { id: item.id }, data: { remindAt: at("2026-11-22T11:00") } });
    await runTick({ prisma, model, push }, at("2026-11-22T11:00"));
    expect(await prisma.message.count({ where: { kind: "reminder" } })).toBe(2);
  });

  it("keeps a repeating reminder going, skipping the night", async () => {
    const user = await makeUser({ lastMorningAt: at("2026-11-22T07:00"), lastCheckinAt: at("2026-11-22T21:30"), lastNightAt: at("2026-11-22T22:00") });
    const item = await prisma.item.create({
      data: { userId: user.id, type: "reminder", title: "اشرب مية", nudge: "شربت مية ولا لسه؟", remindAt: at("2026-11-22T21:30"), dueAt: at("2026-11-22T21:30"), repeatEveryMinutes: 60 },
    });
    const remindAt = async () => (await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).remindAt!.toISOString();

    await runTick({ prisma, model, push }, at("2026-11-22T21:30"));
    expect(await remindAt()).toBe(at("2026-11-22T22:30").toISOString());
    await runTick({ prisma, model, push }, at("2026-11-22T22:30"));
    // 23:30 is past the 23:00 bedtime: the next one is 07:30 tomorrow.
    expect(await remindAt()).toBe(at("2026-11-23T07:30").toISOString());
    expect(await prisma.message.count({ where: { kind: "reminder" } })).toBe(2);
    expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("open");
  });

  it("uses a plain line when a reminder has no nudge", async () => {
    const user = await makeUser({ lastMorningAt: at("2026-11-22T07:00"), lastCheckinAt: at("2026-11-22T09:30") });
    await prisma.item.create({ data: { userId: user.id, type: "task", title: "تجديد الباسبور", remindAt: at("2026-11-22T10:00") } });
    await runTick({ prisma, model, push }, at("2026-11-22T10:00"));
    expect((await prisma.message.findFirstOrThrow({ where: { kind: "reminder" } })).text).toBe("فاكر «تجديد الباسبور»؟ ده وقته.");
  });

  it("follows up after an event and marks it followed up", async () => {
    const user = await makeUser({ lastMorningAt: at("2026-11-22T07:00"), lastCheckinAt: at("2026-11-22T19:00") });
    const item = await prisma.item.create({
      data: { userId: user.id, type: "reminder", title: "Dentist", dueAt: at("2026-11-22T18:00"), followUpAt: at("2026-11-22T20:00") },
    });
    await prisma.device.create({ data: { userId: user.id, platform: "android", pushToken: "ExponentPushToken[ok]" } });
    await runTick({ prisma, model, push }, at("2026-11-22T20:01"));
    expect((await prisma.message.findFirstOrThrow()).kind).toBe("followup");
    expect(pushed).toHaveLength(0); // the phone shows its own local notification for it
    expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).followedUpAt).not.toBeNull();
  });

  it("counts ignored check-ins and resets when the user writes (F7)", async () => {
    const user = await makeUser({ lastMorningAt: at("2026-11-19T07:00"), lastCheckinAt: at("2026-11-19T10:00"), lastUserMessageAt: at("2026-11-19T08:00") });
    await prisma.item.create({ data: { userId: user.id, type: "reminder", title: "4pm meeting", dueAt: at("2026-11-19T16:00") } });
    await runTick({ prisma, model, push }, at("2026-11-19T13:30"));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).ignoredCheckins).toBe(1);

    const app = buildApp({ logger: false }, { prisma, now: () => at("2026-11-19T13:40") });
    await app.inject({ method: "POST", url: "/messages", headers: { [INSTALL_ID_HEADER]: user.authId.replace("install:", "") }, payload: { client_id: "c1", text: "yes ate already", created_at: at("2026-11-19T13:40").toISOString() } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).ignoredCheckins).toBe(0);
    await app.close();
  });

  it("sends the Friday check-up once, with only true lines", async () => {
    const user = await makeUser({ lastActiveAt: at("2026-11-26T20:00"), lastMorningAt: at("2026-11-27T07:00"), checkinIntervalH: "off" });
    await prisma.item.createMany({
      data: [
        { userId: user.id, type: "task", title: "a", status: "done", doneAt: at("2026-11-25T10:00") },
        { userId: user.id, type: "task", title: "b", status: "done", doneAt: at("2026-11-26T10:00") },
        { userId: user.id, type: "reminder", title: "c", status: "open", dueAt: at("2026-11-29T10:00") },
      ],
    });
    await runTick({ prisma, push, model }, at("2026-11-27T11:30")); // Friday
    const msgs = await prisma.message.findMany({ where: { userId: user.id, clientId: { startsWith: "checkup:" } } });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.text).toContain("خلصت 2 حاجات");
    expect(msgs[0]!.text).toContain("الأسبوع الجاي عندك 1 حاجة");
    expect(msgs[0]!.text).not.toContain("عدّى");
    await runTick({ prisma, push, model }, at("2026-11-27T12:30"));
    expect(await prisma.message.count({ where: { userId: user.id, clientId: { startsWith: "checkup:" } } })).toBe(1);
  });

  it("brings back an old memory once a week, never a sensitive one", async () => {
    const user = await makeUser({ lastActiveAt: at("2026-11-23T10:00"), lastMorningAt: at("2026-11-23T07:00"), lastCheckinAt: at("2026-11-23T15:00"), checkinIntervalH: "off" });
    await prisma.memory.createMany({
      data: [
        { userId: user.id, kind: "fact", subject: "mom", content: "her mother is sick", createdAt: at("2026-10-01T10:00") },
        { userId: user.id, kind: "preference", subject: "walking", content: "wants to start walking", createdAt: at("2026-10-10T10:00") },
      ],
    });
    await runTick({ prisma, push, model }, at("2026-11-23T16:30"));
    const sent = await prisma.message.findMany({ where: { userId: user.id, clientId: { startsWith: "memory:" } } });
    expect(sent.length).toBeGreaterThan(0);
    expect(prompts.at(-1)).toContain("walking: wants to start walking");
    expect(prompts.join("\n")).not.toContain("sick");
    // Not again the same week.
    await runTick({ prisma, push, model }, at("2026-11-25T17:00"));
    expect(await prisma.event.count({ where: { userId: user.id, name: "memory_moment" } })).toBe(1);
  });

  it("skips users who haven't been active for a month", async () => {
    await makeUser({ lastActiveAt: at("2026-09-01T10:00") });
    expect(await runTick({ prisma, model, push }, at("2026-11-19T07:00"))).toBe(0);
  });
  it("asks for the status of a passed reminder with a template, once, and pushes it", async () => {
    const user = await makeUser({ lastUserMessageAt: at("2026-11-19T09:00"), checkinIntervalH: "off" });
    await prisma.device.create({ data: { userId: user.id, platform: "android", pushToken: "ExponentPushToken[abc]" } });
    const item = await prisma.item.create({ data: { userId: user.id, type: "reminder", title: "call mum", remindAt: at("2026-11-19T12:00"), dueAt: at("2026-11-19T12:00") } });

    expect(await runTick({ prisma, model, push }, at("2026-11-19T13:00"))).toBe(1);
    const msg = await prisma.message.findFirstOrThrow({ where: { userId: user.id, kind: "followup" } });
    expect(msg.text).toBe("عملت «call mum»؟ 🙂");
    expect(msg.clientId).toBe(`status:item:${item.id}:${at("2026-11-19T13:00").toISOString()}`);
    expect(prompts).toHaveLength(0); // no AI call
    expect(pushed.at(-1)![0]).toMatchObject({ body: "عملت «call mum»؟ 🙂", data: { kind: "followup" } });

    // Not again for the same item, even hours later.
    expect(await runTick({ prisma, model, push }, at("2026-11-19T17:00"))).toBe(0);
  });

  describe("scheduling (only due users each minute)", () => {
    const nextOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).nextTickAt;

    it("sets the next look after a tick and skips the user until then", async () => {
      const user = await makeUser({ lastMorningAt: at("2026-11-19T07:00"), lastCheckinAt: at("2026-11-19T12:30"), lastUserMessageAt: at("2026-11-19T12:30") });
      await runTick({ prisma, model, push }, at("2026-11-19T13:00"));
      expect(await nextOf(user.id)).toEqual(at("2026-11-19T13:10"));
      await runTick({ prisma, model, push }, at("2026-11-19T13:05"));
      expect(await nextOf(user.id)).toEqual(at("2026-11-19T13:10")); // not looked at
    });

    it("leaves a sleeping user alone until wake time", async () => {
      const user = await makeUser({ lastNightAt: at("2026-11-19T22:00") });
      await runTick({ prisma, model, push }, at("2026-11-20T01:00"));
      expect(await nextOf(user.id)).toEqual(at("2026-11-20T07:00"));
      await runTick({ prisma, model, push }, at("2026-11-20T03:00"));
      expect(await prisma.message.count()).toBe(0);
      expect(await runTick({ prisma, model, push }, at("2026-11-20T07:00"))).toBe(1); // good morning
    });

    it("pulls a user in when a reminder comes due, even before their next look", async () => {
      const user = await makeUser({ nextTickAt: at("2026-11-22T10:40"), lastMorningAt: at("2026-11-22T07:00"), lastCheckinAt: at("2026-11-22T09:30") });
      await prisma.item.create({ data: { userId: user.id, type: "reminder", title: "أكلم محمد", remindAt: at("2026-11-22T10:33") } });
      await runTick({ prisma, model, push }, at("2026-11-22T10:32"));
      expect(await prisma.message.count({ where: { kind: "reminder" } })).toBe(0);
      await runTick({ prisma, model, push }, at("2026-11-22T10:33"));
      expect(await prisma.message.count({ where: { kind: "reminder" } })).toBe(1);
    });

    it("works through more users than one batch in a single tick", async () => {
      await prisma.user.createMany({
        data: Array.from({ length: TICK_BATCH + 15 }, () => ({ authId: `install:${randomUUID()}`, timezone: "Africa/Cairo", lastActiveAt: at("2026-11-18T20:00") })),
      });
      await runTick({ prisma, model, push }, at("2026-11-20T03:00")); // all asleep: no messages, just scheduling
      expect(await prisma.user.count({ where: { nextTickAt: at("2026-11-20T07:00") } })).toBe(TICK_BATCH + 15);
    });

    it("stops claiming when its time is up and leaves the rest for the next minute", async () => {
      await prisma.user.createMany({
        data: Array.from({ length: TICK_BATCH + 5 }, () => ({ authId: `install:${randomUUID()}`, timezone: "Africa/Cairo", lastActiveAt: at("2026-11-18T20:00") })),
      });
      let calls = 0;
      const clock = () => (calls++ < 2 ? 0 : TICK_BUDGET_MS); // the first batch uses up the whole budget
      await runTick({ prisma, model, push }, at("2026-11-20T03:00"), clock);
      expect(await prisma.user.count({ where: { nextTickAt: null } })).toBe(5);
    });

    it("tries a failing user again after the lease, without blocking others", async () => {
      const bad = await makeUser();
      const good = await makeUser();
      // A broken time zone makes this user's work throw.
      await prisma.user.update({ where: { id: bad.id }, data: { timezone: "Not/AZone" } });
      await runTick({ prisma, model, push }, at("2026-11-19T07:02"));
      expect(await nextOf(bad.id)).toEqual(new Date(at("2026-11-19T07:02").getTime() + 3 * 60_000));
      expect(await prisma.message.count({ where: { userId: good.id } })).toBe(1);
    });

    it("clears the schedule when waking hours change", async () => {
      const user = await makeUser({ nextTickAt: at("2026-11-20T07:00") });
      const app = buildApp({ logger: false }, { prisma, now: () => at("2026-11-20T01:00") });
      await app.inject({ method: "PATCH", url: "/me", headers: { [INSTALL_ID_HEADER]: user.authId.replace("install:", "") }, payload: { wake_time: "06:00" } });
      expect(await nextOf(user.id)).toBeNull();
      await app.close();
    });
  });
});
