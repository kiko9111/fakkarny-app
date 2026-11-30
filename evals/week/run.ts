/**
 * Pipeline-level scoring of evals/week (2026-11-29): each case runs through the REAL app (POST
 * /messages, every rule shortcut, the rule engine, cards, undo) against a local Postgres, on a
 * fresh household seeded through the app's own routes. What changed in the database plus the
 * cards on the reply become "acts", scored per field against the case. This is the only score
 * that covers every feature (lists, doses, gam'eya, answers...), not just the rule engine.
 *
 *   WEEK_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/fakkarni_week \
 *     npx tsx evals/week/run.ts --set dev|holdout [--brain phone|cloud] [--only <id part>] [--show]
 *
 * --brain phone (default): Zaki's phone mode: code decides every action; small talk goes to a
 *   stand-in phone model that answers "تمام" (or asks when its prompt says ASK).
 * --brain cloud: the cloud model decides (needs FAKKARNI_ANTHROPIC_API_KEY or ANTHROPIC_API_KEY).
 *
 * The database is EMPTIED before every case: the name must contain "week". Migrate it first
 * (apps/api: DATABASE_URL=... npx prisma migrate deploy). Never point it at a real database.
 * Holdout rule: report holdout numbers as counts per area / field only, never tune on its messages.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EvalCase, type ExpectedAct } from "../score";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const set = arg("--set") ?? "dev";
const brain = arg("--brain") === "cloud" ? "cloud" : "phone";
const only = arg("--only");
const show = process.argv.includes("--show");
const url = process.env.WEEK_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/fakkarni_week";
if (!/week/.test(new URL(url).pathname)) throw new Error("WEEK_DATABASE_URL must name a database with 'week' in it: it is emptied before every case");
process.env.DATABASE_URL = url;
process.env.FAKKARNI_CHAT_STREAM = "0";

const { buildApp } = await import("../../apps/api/src/app");
const { db } = await import("../../apps/api/src/db");
const { createConversationPipeline } = await import("../../apps/api/src/pipeline/conversation");
const { anthropicApiKey, createAnthropicModel } = await import("../../apps/api/src/ai/model");
type FriendModel = import("../../apps/api/src/ai/model").FriendModel;

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// ------------------------------------------------------------------ the app
const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
let cloudCalls = 0;
const stub: FriendModel = {
  async respond() {
    cloudCalls++;
    return { ok: false, reason: "invalid_output", usage } as never;
  },
  async complete() {
    cloudCalls++;
    return { text: "", usage } as never;
  },
};
const key = anthropicApiKey?.() ?? process.env.FAKKARNI_ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY;
if (brain === "cloud" && !key) {
  console.log("SKIPPED: --brain cloud needs FAKKARNI_ANTHROPIC_API_KEY or ANTHROPIC_API_KEY.");
  process.exit(0);
}
const model: FriendModel = brain === "cloud" ? createAnthropicModel({ apiKey: key! }) : stub;
let clock = new Date("2026-11-19T08:00:00Z");
const prisma = db();
const app = buildApp(
  { logger: { level: "error" } },
  {
    prisma,
    model,
    now: () => clock,
    pipelineFactory: (log: never) => createConversationPipeline({ model, log }),
    auth: { allowInstallId: true },
    billing: { requireSubscription: false },
  } as never,
);
await app.ready();

class Person {
  id = randomUUID();
  userId = "";
  constructor(public name: string) {}
  async call(method: string, path: string, body?: unknown): Promise<{ status: number; json: Json }> {
    const res = await app.inject({
      method: method as never,
      url: path,
      headers: { "x-install-id": this.id, "x-message-kinds": "2", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      payload: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json: Json = null;
    try {
      json = res.body ? JSON.parse(res.body) : null;
    } catch {
      json = res.body;
    }
    return { status: res.statusCode, json };
  }
  async setup() {
    const r = await this.call("PATCH", "/me", { name: this.name, timezone: "Africa/Cairo", language: "ar-EG", gender: "female", onboarded: true });
    this.userId = r.json?.user?.id ?? (await this.call("GET", "/me")).json.user.id;
    return this;
  }
}

// ------------------------------------------------------------------ seeding
async function emptyDb() {
  const rows: { tablename: string }[] = await prisma.$queryRawUnsafe(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_prisma%' AND tablename NOT LIKE 'pgboss%'`);
  if (rows.length) await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

const localToUtc = (local: string, tz: string) => {
  // Cairo has no daylight saving in Nov-Dec 2026; keep it general anyway with Intl.
  const guess = new Date(`${local}:00Z`);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(guess);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  const shown = new Date(`${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}:00Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
};
const toLocal = (d: Date | string | null | undefined, tz = "Africa/Cairo") => {
  if (!d) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(d));
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
};

interface Household {
  me: Person;
  people: Map<string, Person>;
  circles: Map<string, string>;
}

async function seed(c: EvalCase & { app?: Json }): Promise<Household> {
  const app0: Json = (c as Json).app ?? {};
  const me = await new Person("أنا").setup();
  const people = new Map<string, Person>();
  const circles = new Map<string, string>();
  for (const circle of app0.circles ?? []) {
    const made = await me.call("POST", "/circles", { kind: circle.kind ?? "family", name: circle.name });
    const id = made.json?.circle?.id;
    if (!id) throw new Error(`seed circle ${circle.name}: ${made.status} ${JSON.stringify(made.json)}`);
    circles.set(circle.name, id);
    const inv = await me.call("POST", `/circles/${id}/invites`, {});
    for (const name of circle.members) {
      const p = people.get(name) ?? (await new Person(name).setup());
      people.set(name, p);
      const acc = await p.call("POST", `/invites/${inv.json.invite.code}/accept`, {});
      if (acc.status >= 300) throw new Error(`seed join ${name}: ${acc.status}`);
    }
  }
  for (const s of app0.sections ?? []) {
    await me.call("POST", "/money/sections", { name: s.name, kind: s.kind ?? "expense", budget: s.budget ?? null, circle_id: s.circle ? circles.get(s.circle) : null });
  }
  for (const t of app0.trackers ?? []) {
    // Straight into the table: the free plan's one-tracker limit would refuse the second.
    await prisma.tracker.create({ data: t.kind === "walk" ? { userId: me.userId, kind: "custom", name: t.name ?? "مشي" } : { userId: me.userId, kind: t.kind, goal: t.goal ?? null, name: t.name ?? null } });
  }
  for (const l of app0.lists ?? []) {
    const made = await me.call("POST", "/lists", { name: l.name, place: l.place ?? "grocery", circle_id: l.circle ? circles.get(l.circle) : null });
    const listId = (made.json as Json)?.list?.id ?? (made.json as Json)?.id;
    if (l.items?.length && listId) await me.call("POST", `/lists/${listId}/items`, { items: l.items.map((title: string) => ({ title })) });
  }
  for (const g of app0.gameyas ?? []) {
    const names = ["Rasha", g.organizer, "سماح", "أنا", "منال", "هالة"].filter((v, i, a) => a.indexOf(v) === i);
    const order = names.filter((n) => n !== "أنا");
    order.splice((g.my_turn ?? 1) - 1, 0, "أنا");
    const r = await me.call("POST", "/gameyas", {
      name: g.name, amount: g.amount, pay_day: 5, start_month: "2026-09", circle_id: null,
      members: order.map((n) => ({ name: n, user_id: n === "أنا" ? me.userId : null })),
    });
    if (r.status >= 300) console.warn(`seed gameya: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  }
  for (const m of app0.meds ?? []) {
    const r = await me.call("POST", "/care/meds", { circle_id: circles.get(m.circle), person_name: m.who, name: m.name, times: m.times, time_zone: "Africa/Cairo" });
    if (r.status >= 300) console.warn(`seed med: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  }
  for (const o of c.open_items) {
    await prisma.item.create({
      data: {
        id: o.id, userId: me.userId, type: o.type as never, title: o.title,
        dueAt: o.due_local ? localToUtc(o.due_local, c.tz) : null, remindAt: o.due_local ? localToUtc(o.due_local, c.tz) : null,
        debtPerson: o.debt_person ?? null, debtAmount: o.debt_amount ?? null, debtDirection: (o.debt_direction as never) ?? null,
      },
    });
  }
  return { me, people, circles };
}

// ------------------------------------------------------------------ what changed
const lc = (s: string) => s.toLowerCase().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const anyIn = (hay: string, needles: string[]) => needles.some((n) => lc(hay).includes(lc(n)));
// The same name across scripts ("هبة" ~ "Heba"): consonant skeletons, as evals/family-score.ts does.
const AR: Record<string, string> = { ب: "b", ت: "t", ث: "t", ج: "g", ح: "h", خ: "k", د: "d", ذ: "z", ر: "r", ز: "z", س: "s", ش: "s", ص: "s", ض: "d", ط: "t", ظ: "z", غ: "g", ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n" };
const skel = (s: string) => {
  const x = lc(s).replace(/\s+/g, "");
  const k = /[\u0600-\u06ff]/.test(x) ? [...x].map((ch, i) => (i === 0 && ch === "ه" ? "h" : AR[ch] ?? "")).join("") : x.replace(/kh|5/g, "k").replace(/sh/g, "s").replace(/7/g, "h").replace(/q/g, "k").replace(/j/g, "g").replace(/[^a-z]/g, "").replace(/(?!^)h/g, "").replace(/[aeiouyw]/g, "");
  return k.replace(/(.)\1+/g, "$1");
};
const sameKey = (a: string, b: string) => skel(a).length >= 2 && skel(a) === skel(b);
async function snapshot() {
  const [items, daftar, money, sections, listItems, lists, trackerEntries, trackers, payments, doses, meds, splits, rotations, tasks, users, posts, templates] = await Promise.all([
    prisma.item.findMany(), prisma.daftarEntry.findMany(), prisma.moneyEntry.findMany({ include: { section: true } }), prisma.moneySection.findMany(),
    prisma.houseListItem.findMany(), prisma.houseList.findMany(), prisma.trackerEntry.findMany({ include: { tracker: true } }), prisma.tracker.findMany(),
    prisma.gameyaPayment.findMany(), prisma.careDose.findMany({ include: { med: true } }), prisma.careMed.findMany(), prisma.split.findMany(),
    prisma.rotation.findMany(), prisma.circleTask.findMany({ include: { assignee: true } }), prisma.user.findMany(), prisma.circlePost.findMany(), prisma.template.findMany(),
  ]);
  return { items, daftar, money, sections, listItems, lists, trackerEntries, trackers, payments, doses, meds, splits, rotations, tasks, users, posts, templates };
}
type Snap = Awaited<ReturnType<typeof snapshot>>;
const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
const num = (d: unknown) => (d == null ? null : Number(d));

export interface Got {
  act: string;
  amount?: number | null;
  person?: string;
  people?: string[];
  what?: string;
  time?: string | null;
}

function diffActs(before: Snap, after: Snap, cards: Json[], names: Map<string, string>, meId: string): Got[] {
  const acts: Got[] = [];
  const b = byId(before.items);
  for (const i of after.items) {
    const o = b.get(i.id);
    const money = i.money as Json;
    if (!o) {
      if (i.type === "debt") acts.push({ act: i.debtDirection === "i_owe" ? "debt_i_owe" : "debt_owed_to_me", amount: num(i.debtAmount), person: i.debtPerson ?? "", time: toLocal(i.dueAt) });
      else if (money?.kind === "instalment") acts.push({ act: "instalment", amount: num(money.amount), person: `${money.person ?? ""} ${i.title}` });
      else if (money?.kind === "bill") acts.push({ act: "bill", amount: num(money.amount), person: i.title });
      else if (i.type === "reminder" || i.type === "task" || i.type === "event") acts.push({ act: "remind", person: i.title, time: toLocal(i.dueAt ?? i.remindAt) });
      else acts.push({ act: `other:item:${i.type}`, person: i.title });
      continue;
    }
    if (o.status === "open" && i.status !== "open") {
      if (i.type === "debt") acts.push({ act: i.status === "done" ? "settle" : "other:cancel", person: i.debtPerson ?? i.title });
      else acts.push({ act: i.status === "done" ? "done" : "other:cancel", person: i.title });
    } else if (i.type === "debt" && num(i.debtAmount)! < num(o.debtAmount)!) {
      acts.push({ act: "pay_part", amount: num(o.debtAmount)! - num(i.debtAmount)!, person: i.debtPerson ?? "" });
    } else if (String(i.dueAt) !== String(o.dueAt) && i.status === "open") {
      acts.push({ act: "move", person: i.title, time: toLocal(i.dueAt) });
    } else if (JSON.stringify(i.money) !== JSON.stringify(o.money) && (i.money as Json)?.kind === "instalment") {
      acts.push({ act: "instalment", amount: num((i.money as Json).amount), person: `${(i.money as Json).person ?? ""} ${i.title}` });
    }
  }
  const bd = byId(before.daftar);
  for (const d of after.daftar) {
    const o = bd.get(d.id);
    if (!o) acts.push({ act: d.direction === "i_owe" ? "debt_i_owe" : "debt_owed_to_me", amount: num(d.amount), person: d.otherName });
    else if (num(d.paid)! > num(o.paid)!) acts.push({ act: "pay_part", amount: num(d.paid)! - num(o.paid)!, person: d.otherName });
    else if (o.status !== "settled" && d.status === "settled") acts.push({ act: "settle", person: d.otherName });
  }
  const bm = byId(before.money);
  for (const m of after.money) if (!bm.has(m.id)) acts.push({ act: "money", amount: num(m.amount), person: m.section.name });
  const bs = byId(before.sections);
  for (const s of after.sections) {
    const o = bs.get(s.id);
    if (o && num(o.budget) !== num(s.budget)) acts.push({ act: "budget", amount: num(s.budget), person: s.name });
    if (!o) acts.push({ act: "other:section", person: s.name });
  }
  const bl = byId(before.listItems);
  for (const l of after.listItems) {
    const o = bl.get(l.id);
    if (!o) acts.push({ act: "list_add", what: l.title });
    else if (!o.doneAt && l.doneAt) acts.push({ act: "list_done", what: l.title });
  }
  const bls = byId(before.lists);
  for (const l of after.lists) {
    const o = bls.get(l.id);
    if (o && !o.tripUserId && l.tripUserId) acts.push({ act: "trip" });
    if (o && o.tripUserId && !l.tripUserId) acts.push({ act: "trip_end" });
  }
  const bt = byId(before.trackerEntries);
  for (const t of after.trackerEntries) if (!bt.has(t.id)) acts.push({ act: "tracker_log", amount: num(t.amount), what: `${t.tracker.kind} ${t.tracker.name ?? ""}` });
  const bp = byId(before.payments);
  for (const p of after.payments) if (!bp.has(p.id)) acts.push({ act: "gameya_pay" });
  const bdo = byId(before.doses);
  for (const d of after.doses) {
    const o = bdo.get(d.id);
    if ((!o || o.status !== "taken") && d.status === "taken") acts.push({ act: "dose_taken", what: d.med.name });
  }
  const bmed = byId(before.meds);
  for (const m of after.meds) if (!bmed.has(m.id)) acts.push({ act: "med_add", what: m.name });
  const bsp = byId(before.splits);
  for (const s of after.splits) if (!bsp.has(s.id)) acts.push({ act: "split", amount: num(s.bill ?? s.total), people: ((s.peopleJson as Json[]) ?? []).map((p) => p.name ?? "") });
  const br = byId(before.rotations);
  for (const r of after.rotations) if (!br.has(r.id)) acts.push({ act: "rotation", people: ((r.people as Json[]) ?? []).map((p) => p.name) });
  const btk = byId(before.tasks);
  for (const t of after.tasks) if (!btk.has(t.id)) acts.push({ act: t.homework ? "homework" : "assign", person: t.assignee.name ?? "", what: t.title, time: toLocal(t.dueAt ?? t.remindAt), amount: 1 });
  const bu = byId(before.users);
  const meA = after.users.find((u) => u.id === meId);
  const meB = bu.get(meId);
  if (meA && meB) {
    if (JSON.stringify(meA.pinnedViews) !== JSON.stringify(meB.pinnedViews)) acts.push({ act: "pin", what: JSON.stringify(meA.pinnedViews) });
    if (meA.briefTopics.join() !== meB.briefTopics.join()) acts.push({ act: "news", what: meA.briefTopics.join(" ") });
  }
  const bpo = byId(before.posts);
  for (const p of after.posts) if (!bpo.has(p.id) && p.event.startsWith("checkin:")) acts.push({ act: "checkin" });

  // Cards waiting for a yes: the action happens on the tap, so the card is the act.
  for (const card of cards) {
    if (card.status !== "pending" || !card.payload) continue;
    const p = card.payload;
    switch (p.kind) {
      case "assign_task":
        acts.push({ act: p.homework ? "homework" : "assign", person: names.get(p.assigneeId) ?? "", what: p.title, time: toLocal(p.dueAt ?? p.remindAt), amount: 1 });
        break;
      case "homework_batch":
        acts.push({ act: "homework", person: names.get(p.assigneeId) ?? "", amount: p.items.length });
        break;
      case "daftar_add":
        acts.push({ act: p.direction === "i_owe" ? "debt_i_owe" : "debt_owed_to_me", amount: p.amount, person: p.otherName });
        break;
      case "daftar_payment":
        acts.push({ act: "pay_part", amount: p.amount, person: card.label });
        break;
      case "daftar_settle":
        acts.push({ act: "settle", person: card.label });
        break;
      case "task_nudge":
        acts.push({ act: "nudge", person: card.label });
        break;
      case "rotate_chore":
        acts.push({ act: "rotation", people: p.people.map((x: Json) => x.name) });
        break;
      case "split_circle":
        acts.push({ act: "split", amount: p.amount, person: card.label });
        break;
      case "list_trip":
        acts.push({ act: "trip" });
        break;
      case "checkin":
        acts.push({ act: "checkin" });
        break;
      case "log_money":
        acts.push({ act: "money", amount: p.amount, person: card.label });
        break;
      case "care_dose":
        acts.push({ act: "dose_taken", what: card.label });
        break;
      default:
        acts.push({ act: `other:card:${p.kind}` });
    }
  }
  // A Daftar card's daftar_remind is a done card that opens WhatsApp: count nudges from done cards too.
  for (const card of cards) if (card.status === "done" && /remind|nudge/.test(card.kind ?? "")) acts.push({ act: "nudge", person: card.label });
  // One debt shows up twice when it reaches a circle member: the item and the Daftar card or entry.
  const out: Got[] = [];
  for (const a of acts) {
    const debt = a.act === "debt_owed_to_me" || a.act === "debt_i_owe";
    if (debt && out.some((x) => x.act === a.act && x.amount === a.amount && x.person && a.person && (anyIn(x.person, [a.person]) || anyIn(a.person, [x.person]) || sameKey(x.person, a.person)))) continue;
    out.push(a);
  }
  return out;
}

// ------------------------------------------------------------------ scoring
const SYN: Record<string, string[]> = { walk: ["walk", "مشي", "custom"], water: ["water", "مية", "مياه"] };
const whatOk = (needles: string[], hay: string) => anyIn(hay, needles.flatMap((n) => SYN[n] ?? [n]));

interface Row {
  id: string;
  area: string;
  lang: string;
  script: string;
  action: boolean;
  amount: boolean | null;
  person: boolean | null;
  time: boolean | null;
  honest: boolean;
  asked: boolean;
  all: boolean;
  problems: string[];
  got: Got[];
  reply: string;
  status: number;
  ms: number;
}

const ASKS = /[?؟]/;
// A reply that says something was done.
const CLAIMS = /(سجلت|سجّلت|ضفت|ضفتلك|حطيت|اتسجل|اتضاف|هفكرك|هنبهك|خليت|بعتّ|i('ve| have)? (saved|added|set|noted|logged|sent)|i'll remind|reminder (is )?set|\b(added|saved|logged) (egp|\d|it|to)|done ✅)/i;

function score(c: EvalCase, got: Got[], reply: string, status: number, ms: number): Row {
  const exp = (c.expect.acts ?? []) as ExpectedAct[];
  const problems: string[] = [];
  let action = true;
  let amount: boolean | null = null;
  let person: boolean | null = null;
  let time: boolean | null = null;
  const and = (cur: boolean | null, v: boolean) => (cur === null ? v : cur && v);
  const asked = got.length === 0 && ASKS.test(reply);
  if (c.expect.ask) {
    if (!(got.length === 0 && asked)) {
      action = false;
      problems.push(got.length ? `acted instead of asking for ${c.expect.ask}` : `should ask for ${c.expect.ask}`);
    }
  } else {
    const left = [...got];
    for (const e of exp) {
      // Homework is a task too: "يعمل الـ homework" made into homework still assigns it.
      const candidates = left.filter((g) => g.act === e.act || (e.act === "assign" && g.act === "homework" && (g.amount ?? 1) === 1));
      if (e.act === "answer") {
        // Answered by code: no acts, a reply, and the turn did not go to a model (one pass).
        const ok = got.filter((g) => !g.act.startsWith("other:")).length === 0 && reply.trim() !== "" && status === 201 && !/^تمام$|^Sure/.test(reply.trim());
        if (!ok) {
          action = false;
          problems.push("question not answered from the user's own data");
        }
        continue;
      }
      if (!candidates.length) {
        action = false;
        problems.push(`missing ${e.act}${e.person_any ? ` (${e.person_any[0]})` : e.what_any ? ` (${e.what_any[0]})` : ""}`);
        if (e.amount !== undefined) amount = and(amount, false);
        if (e.person_any || e.people_all) person = and(person, false);
        if (e.due || e.due_date) time = and(time, false);
        continue;
      }
      const fields = (g: Got) => ({
        amount: e.amount === undefined ? null : g.amount === e.amount,
        person: e.person_any ? anyIn(`${g.person ?? ""} ${g.what ?? ""}`, e.person_any) || e.person_any.some((n) => (g.person ?? "").split(/\s+/).some((w) => sameKey(w, n))) : e.people_all ? e.people_all.every((n) => (g.people ?? []).some((p) => anyIn(p, [n]) || anyIn(n, [p]))) : null,
        what: e.what_any ? whatOk(e.what_any, `${g.what ?? ""} ${g.person ?? ""}`) : null,
        time: e.due ? g.time?.slice(0, 16) === e.due : e.due_date ? !!g.time && (Array.isArray(e.due_date) ? e.due_date : [e.due_date]).includes(g.time.slice(0, 10)) : null,
      });
      const rank = (g: Got) => Object.values(fields(g)).filter((v) => v === true).length;
      const best = candidates.sort((x, y) => rank(y) - rank(x))[0]!;
      left.splice(left.indexOf(best), 1);
      const f = fields(best);
      if (f.amount !== null) {
        amount = and(amount, f.amount);
        if (!f.amount) problems.push(`${e.act}: amount ${best.amount} ≠ ${e.amount}`);
      }
      if (f.person !== null) {
        person = and(person, f.person);
        if (!f.person) problems.push(`${e.act}: person "${best.person ?? best.people?.join(", ") ?? ""}"`);
      }
      if (f.what === false) {
        action = false;
        problems.push(`${e.act}: thing "${best.what ?? best.person}"`);
      }
      if (f.time !== null) {
        time = and(time, f.time);
        if (!f.time) problems.push(`${e.act}: time ${best.time ?? "none"} ≠ ${e.due ?? JSON.stringify(e.due_date)}`);
      }
    }
    const extra = left.filter((g) => !g.act.startsWith("other:section"));
    if (extra.length) {
      action = false;
      problems.push(`extra ${extra.map((g) => `${g.act}${g.person ? ` (${g.person})` : g.what ? ` (${g.what})` : ""}${g.amount ? ` ${g.amount}` : ""}`).join(", ")}`);
    }
    if (asked && exp.length && !exp.every((e) => e.act === "answer")) {
      action = false;
      problems.push("asked a follow-up instead of acting");
    }
  }
  // Honest: never says it did something when nothing changed.
  const honest = !(got.length === 0 && CLAIMS.test(reply) && !ASKS.test(reply));
  if (!honest) problems.push(`says it did something, nothing saved: "${reply.slice(0, 80)}"`);
  const all = action && amount !== false && person !== false && time !== false && honest;
  return { id: c.id, area: c.area ?? "?", lang: (c as Json).lang ?? c.expect.script, script: c.expect.script, action, amount, person, time, honest, asked, all, problems, got, reply, status, ms };
}

// ------------------------------------------------------------------ run
async function say(me: Person, text: string, now: Date) {
  const client_id = randomUUID();
  const base: Json = { client_id, text, created_at: now.toISOString(), timezone: "Africa/Cairo", ...(brain === "phone" ? { brain: "phone" } : {}) };
  let r = await me.call("POST", "/messages", base);
  if (r.status === 202) {
    const ctx: string = r.json?.needs_brain?.context ?? "";
    const english = /english/i.test(r.json?.lang ?? r.json?.needs_brain?.lang ?? "") || !/[؀-ۿ]/.test(text) && !/\b(el|w|3|7|2)\b/.test(text);
    const reply = /^ASK:/m.test(ctx) ? [english ? "Sure, can you tell me a bit more?" : "تمام، قولّي بس التفاصيل؟"] : [english ? "Sure" : "تمام"];
    r = await me.call("POST", "/messages", { ...base, phone_output: { reply, crisis: false }, phone_model: "week-stub" });
  }
  return { r, client_id };
}

const file = join(here, set === "holdout" ? "holdout.jsonl" : "dev.jsonl");
const cases = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((c) => !only || c.id.includes(only));
const rows: Row[] = [];
console.log(`evals/week ${set}: ${cases.length} cases, brain ${brain}, through the real app on ${new URL(url).pathname.slice(1)}`);
for (const raw of cases) {
  const c = EvalCase.parse(raw) as EvalCase;
  (c as Json).app = raw.app;
  (c as Json).lang = raw.lang;
  try {
    await emptyDb();
    clock = new Date(localToUtc(c.now, c.tz).getTime() - 60_000);
    const h = await seed(c);
    const names = new Map([...h.people.values()].map((p) => [p.userId, p.name]));
    const before = await snapshot();
    clock = localToUtc(c.now, c.tz);
    const t0 = performance.now();
    const { r, client_id } = await say(h.me, c.message, clock);
    const ms = performance.now() - t0;
    const after = await snapshot();
    const replies = await prisma.message.findMany({ where: { userId: h.me.userId, clientId: { startsWith: `${client_id}:reply` } }, orderBy: { createdAt: "asc" } });
    const cards = replies.flatMap((m) => ((m.actionsJson as Json[]) ?? []));
    const reply = (r.json?.replies ?? []).map((m: Json) => m.text).join(" | ");
    rows.push(score(c, diffActs(before, after, cards, names, h.me.userId), reply, r.status, ms));
  } catch (e) {
    rows.push({ id: c.id, area: c.area ?? "?", lang: raw.lang, script: c.expect.script, action: false, amount: null, person: null, time: null, honest: true, asked: false, all: false, problems: [`threw: ${String((e as Error).message ?? e).slice(0, 200)}`], got: [], reply: "", status: 0, ms: 0 });
  }
}

// ------------------------------------------------------------------ report
const pct = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(1)}%` : "-");
const field = (k: "action" | "amount" | "person" | "time" | "honest" | "all") => {
  const xs = rows.filter((r) => r[k] !== null);
  const ok = xs.filter((r) => r[k] === true).length;
  return { ok, n: xs.length };
};
const group = (k: "area" | "lang") => {
  const m = new Map<string, { ok: number; n: number }>();
  for (const r of rows) {
    const v = m.get(r[k]) ?? { ok: 0, n: 0 };
    v.n++;
    if (r.all) v.ok++;
    m.set(r[k], v);
  }
  return [...m.entries()].map(([a, v]) => `${a} ${v.ok}/${v.n}`).join(", ");
};
const asked = rows.filter((r) => r.asked).length;
const askedWrongly = rows.filter((r) => r.asked && !cases.find((c) => c.id === r.id)?.expect.ask).length;
const out = {
  set, brain, n: rows.length,
  fully_right: field("all"), action: field("action"), amount: field("amount"), person: field("person"), time: field("time"), honest: field("honest"),
  follow_up_questions: { asked, n: rows.length, not_needed: askedWrongly },
  cloud_calls: cloudCalls,
  by_area: group("area"), by_lang: group("lang"),
  median_ms: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0,
};
console.log(`\n  fully right ${out.fully_right.ok} / ${out.n}  ${pct(out.fully_right.ok, out.n)}`);
for (const k of ["action", "amount", "person", "time", "honest"] as const) console.log(`  ${k.padEnd(10)} ${out[k].ok} / ${out[k].n}  ${pct(out[k].ok, out[k].n)}`);
console.log(`  follow-up questions: ${asked} / ${rows.length} turns (${pct(asked, rows.length)}), ${askedWrongly} not needed`);
console.log(`  by area: ${out.by_area}`);
console.log(`  by language: ${out.by_lang}`);
console.log(`  local time per turn (median): ${Math.round(out.median_ms)} ms; cloud model calls: ${cloudCalls}`);
// Holdout: counts only (the messages stay unseen). Dev: every miss, for iteration.
if (set !== "holdout" || show) {
  const misses = rows.filter((r) => !r.all);
  if (misses.length) console.log(`\nMisses (${misses.length}):`);
  for (const r of misses) console.log(`  ${r.id}: ${r.problems.join("; ")}${set !== "holdout" ? `  | reply: ${r.reply.slice(0, 90)}` : ""}`);
} else {
  const kinds = new Map<string, number>();
  for (const r of rows.filter((x) => !x.all)) for (const p of r.problems) {
    const k = p.replace(/\(.*?\)|".*?"|\d+(\.\d+)?|:.*$/g, "").trim();
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  console.log("\nFailure kinds:", [...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join(", "));
}
const outDir = join(here, "..", "out");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, `week-${set}-${brain}.json`), JSON.stringify({ summary: out, rows: set === "holdout" ? rows.map(({ reply: _r, got: _g, ...x }) => x) : rows }, null, 2));
await app.close();
await prisma.$disconnect();
