import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { INSTALL_ID_HEADER, PostMessageResponse, readRule } from "@fakkarni/shared";
import { buildApp } from "../app";
import type { FriendModel, FriendModelResult } from "../ai/model";
import { hasTestDb, resetDb, testPrisma } from "../../test/db";
import { createConversationPipeline } from "./conversation";
import { postDueReminders } from "../proactive/tick";
import { runRotationTick } from "../rotations/store";

const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

function model(queue: FriendModelResult[]): FriendModel {
  return {
    async respond() {
      const next = queue.shift();
      if (!next) throw new Error("no scripted response");
      return next;
    },
    async complete() {
      return { text: "summary", usage };
    },
  };
}

// The flex step (pipeline/flex.ts) through the real routes: repeat rules, part payback, instalments.
describe.skipIf(!hasTestDb)("flex step in the conversation", () => {
  const prisma = testPrisma();
  // Thursday 2026-11-19 12:00 in Cairo.
  const now = new Date("2026-11-19T10:00:00.000Z");
  const headers = { [INSTALL_ID_HEADER]: randomUUID() };
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  const phone = (text: string) => ({ client_id: randomUUID(), text, created_at: now.toISOString(), timezone: "Africa/Cairo", brain: "phone" });

  it("phone brain: chosen weekdays become a repeat rule, and the reply says it", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("فكرني بالجيم كل حد وتلات الساعة 8 بالليل") });
    expect(res.statusCode).toBe(201);
    const body = PostMessageResponse.parse(res.json());
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.repeat_rule).toMatchObject({ freq: "week", days: [0, 2], times: ["20:00"] });
    // Sunday 22 Nov, 20:00 Cairo.
    expect(body.items[0]!.remind_at).toBe("2026-11-22T18:00:00.000Z");
    expect(body.replies[0]!.text).toContain("كل");
  });

  it("cloud: a monthly bill gets its rule and money; the tick moves it to the next month", async () => {
    const reply: FriendModelResult = { ok: true, usage, output: { reply: ["تمام!"], create_items: [{ type: "reminder", title: "النت", due_at_local: "2026-12-05T10:00" }], update_items: [], save_memories: [], crisis: false } };
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([reply]) }) });
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: { client_id: randomUUID(), text: "فكرني أدفع النت 300 يوم 5 كل شهر", created_at: now.toISOString(), timezone: "Africa/Cairo" } });
    const body = PostMessageResponse.parse(res.json());
    const item = body.items.find((i) => i.repeat_rule);
    expect(item?.repeat_rule).toMatchObject({ freq: "month", month_day: 5 });
    expect(item?.money).toMatchObject({ kind: "bill", amount: 300 });
    const stored = await prisma.item.findUniqueOrThrow({ where: { id: item!.id } });
    expect(stored.remindAt?.toISOString()).toBe("2026-12-05T08:00:00.000Z");

    // The reminder comes due: the chat line is written and it moves to 5 January.
    const user = await prisma.user.findFirstOrThrow();
    await postDueReminders(prisma, user, new Date("2026-12-05T08:01:00.000Z"));
    const after = await prisma.item.findUniqueOrThrow({ where: { id: item!.id } });
    expect(after.status).toBe("open");
    expect(after.remindAt?.toISOString()).toBe("2027-01-05T08:00:00.000Z");
    expect(readRule(after.repeatRule)?.month_day).toBe(5);
  });

  it("phone brain: part of a debt paid back lowers the debt (with Undo), not settles it", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    await app.inject({ method: "POST", url: "/messages", headers, payload: phone("سلفت أحمد 2000") });
    const debt = await prisma.item.findFirstOrThrow({ where: { type: "debt" } });
    expect(Number(debt.debtAmount)).toBe(2000);
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("أحمد رجعلي 500 من الـ2000") });
    const body = PostMessageResponse.parse(res.json());
    const after = await prisma.item.findUniqueOrThrow({ where: { id: debt.id } });
    expect(after.status).toBe("open");
    expect(Number(after.debtAmount)).toBe(1500);
    const card = body.replies.flatMap((r) => r.actions ?? []).find((c) => c.kind === "daftar_payment");
    expect(card).toMatchObject({ status: "done", undoable: true });
  });

  it("phone brain: a loan paid over 4 months gets a monthly instalment reminder", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    await app.inject({ method: "POST", url: "/messages", headers, payload: phone("سلفت كريم 4000 وهيرجعهم على 4 شهور") });
    const reminder = await prisma.item.findFirstOrThrow({ where: { type: "reminder" } });
    expect(readRule(reminder.repeatRule)).toMatchObject({ freq: "month", count: 4 });
    expect(reminder.money).toMatchObject({ kind: "instalment", amount: 1000, direction: "owed_to_me" });
    // Saying it again doesn't make a second instalment reminder.
    await app.inject({ method: "POST", url: "/messages", headers, payload: phone("كريم هيرجع الـ4000 على 4 شهور") });
    expect(await prisma.item.count({ where: { type: "reminder" } })).toBe(1);
  });

  it("phone brain: details go on the plan made, and on a plan already there", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("فكرني بالدكتور بكرة الساعة 5، رقم الحجز: 4521") });
    const body = PostMessageResponse.parse(res.json());
    expect(body.items[0]!.details).toEqual([{ key: "code", value: "4521" }]);
    const item = await prisma.item.findUniqueOrThrow({ where: { id: body.items[0]!.id } });
    const res2 = await app.inject({ method: "POST", url: "/messages", headers, payload: phone(`ضيف على ${item.title}: العنوان 12 شارع التحرير`) });
    expect(res2.statusCode).toBe(201);
    const after = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
    expect(after.details).toEqual([{ key: "code", value: "4521" }, { key: "address", value: "12 شارع التحرير" }]);
  });

  it("phone brain: a chore by turns waits for a tap, then the tick says whose turn it is", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("الغسيل بالدور بين سارة وعمر كل يوم الساعة 8 بالليل") });
    const body = PostMessageResponse.parse(res.json());
    const msg = body.replies.find((r) => r.actions?.some((c) => c.kind === "rotate_chore"))!;
    const c = msg.actions!.find((x) => x.kind === "rotate_chore")!;
    expect(c.status).toBe("pending");
    expect(await prisma.rotation.count()).toBe(0);
    const tap = await app.inject({ method: "POST", url: `/messages/${msg.id}/actions/${c.id}`, headers, payload: { confirm: true } });
    expect(tap.statusCode).toBe(200);
    const r = await prisma.rotation.findFirstOrThrow();
    expect(r.title).toBe("الغسيل");
    expect(r.nextAt?.toISOString()).toBe("2026-11-19T18:00:00.000Z");
    // 20:00 Cairo: Sara's turn is told to the user (Sara isn't on Zaki); tomorrow it's Omar's.
    expect(await runRotationTick({ prisma }, new Date("2026-11-19T18:00:30.000Z"))).toBe(1);
    const line = await prisma.message.findFirstOrThrow({ where: { clientId: { startsWith: "turn:" } } });
    expect(line.text).toContain("سارة");
    const moved = await prisma.rotation.findFirstOrThrow();
    expect(moved.turn).toBe(1);
    expect(moved.nextAt?.toISOString()).toBe("2026-11-20T18:00:00.000Z");
    const list = await app.inject({ method: "GET", url: "/rotations", headers });
    expect(list.json().rotations[0]).toMatchObject({ title: "الغسيل", turn: 1, mine: true });
  });

  it("step 3: a view in words is answered by code, and a pinned one shows in GET /views", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    await app.inject({ method: "POST", url: "/messages", headers, payload: phone("سلفت أحمد 2000") });
    const res = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("أحمد عليه كام؟") });
    const body = PostMessageResponse.parse(res.json());
    expect(body.items).toHaveLength(0);
    expect(body.replies[0]!.text).toContain("2,000");
    // Cloud mode too: the model is never called (its queue is empty).
    const cloud = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    const pin = await cloud.inject({ method: "POST", url: "/messages", headers, payload: { client_id: randomUUID(), text: "ثبتلي اللي على أحمد", created_at: now.toISOString(), timezone: "Africa/Cairo" } });
    const pinned = PostMessageResponse.parse(pin.json());
    const c = pinned.replies.flatMap((r) => r.actions ?? []).find((a) => a.kind === "pin_view");
    expect(c).toMatchObject({ status: "done", undoable: true });
    const views = (await app.inject({ method: "GET", url: "/views", headers })).json().views;
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ view: { subject: "debts" }, route: "/money?part=people" });
    expect(views[0].value).toContain("2,000");
    // Undo takes it off Today.
    const undo = await app.inject({ method: "POST", url: `/messages/${pinned.replies.at(-1)!.id}/actions/${c!.id}`, headers, payload: { undo: true } });
    expect(undo.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/views", headers })).json().views).toHaveLength(0);
  });

  it("step 3: a template is saved from one message and used by another", async () => {
    const app = buildApp({ logger: false }, { prisma, now: () => now, pipeline: createConversationPipeline({ model: model([]) }) });
    const save = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("اعمل قالب لشنطة المدرسة: كراسات، أقلام، سندوتش، مية") });
    expect(save.statusCode).toBe(201);
    expect(await prisma.item.count()).toBe(0);
    const list = (await app.inject({ method: "GET", url: "/templates", headers })).json().templates;
    expect(list[0]).toMatchObject({ name: "شنطة المدرسة", items: ["كراسات", "أقلام", "سندوتش", "مية"] });
    const use = await app.inject({ method: "POST", url: "/messages", headers, payload: phone("استخدم قالب شنطة المدرسة بكرة الساعة 7") });
    const body = PostMessageResponse.parse(use.json());
    expect(body.items.map((i) => i.title)).toEqual(["كراسات", "أقلام", "سندوتش", "مية"]);
    // 07:00 Cairo on Friday 20 Nov; one reminder for the whole checklist.
    expect(body.items[0]!.remind_at).toBe("2026-11-20T05:00:00.000Z");
    expect(body.items.filter((i) => i.remind_at)).toHaveLength(1);
  });
});

