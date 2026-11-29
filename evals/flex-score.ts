/**
 * Scoring for evals/flex (step 1 of "every feature fully flexible", 2026-11-28): did one message
 * build the right repeat rule, part payment, instalments or recurring bill, and nothing of the
 * kind for look-alikes? Pure: flex.ts feeds it the actions after the conversation's flex step.
 */
import type { AppAction, CreateItemAction, RepeatRule, UpdateItemAction } from "@fakkarni/shared";
import { fold } from "@fakkarni/shared";
import { mentions } from "../apps/api/src/pipeline/flex";

const KNOWN_KEYS = new Set(["code", "phone", "address", "place", "link", "size", "note"]);

export interface FlexCase {
  id: string;
  area: string;
  message: string;
  now: string;
  open_items?: { id: string; type: string; title: string; debt_person?: string; debt_amount?: number; debt_direction?: "owed_to_me" | "i_owe" }[];
  expect: {
    repeat?: Partial<{ freq: string; every: number; days: number[]; month_day: number; nth: number; month: number; skip: number[]; until: string; count: number; time: string }>;
    interval?: number;
    payment?: { person: string[]; amount: number };
    settle?: { person: string[] };
    instalments?: { person: string[]; total: number; count: number };
    bill?: { amount: number; freq: string; month_day?: number; every?: number };
    none?: boolean;
    none_payment?: boolean;
    /** Step 2: details on what the turn made or on an open plan (known keys must match; any other label is the user's own). */
    details?: { key: string; value: string }[];
    rotation?: { people: string[]; freq?: string; title?: string; days?: number[] };
    /** Step 3: a view in words (pin = put it on Today). A field left out must stay empty, except period. */
    view?: { subject: string; period?: string; person?: string; section?: string; pin: boolean };
    template_save?: { name: string; items: string[] };
    template_use?: { name: string; count: number; time?: string };
  };
  /** Step 3: the user's saved templates. */
  templates?: { name: string; items: string[] }[];
}

export interface FlexOut {
  create_items: CreateItemAction[];
  update_items: UpdateItemAction[];
  app_actions: AppAction[];
}

const sameSet = (a: number[] = [], b: number[] = []) => a.length === b.length && a.every((x) => b.includes(x));
const anyName = (got: string | undefined | null, names: string[]) => Boolean(got && names.some((n) => mentions(got, n) || mentions(n, got)));

function ruleMatches(r: RepeatRule, want: NonNullable<FlexCase["expect"]["repeat"]>): string[] {
  const bad: string[] = [];
  if (want.freq && r.freq !== want.freq) bad.push(`freq ${r.freq}≠${want.freq}`);
  if ((want.every ?? 1) !== r.every) bad.push(`every ${r.every}≠${want.every ?? 1}`);
  if (want.days && !sameSet(r.days.length ? r.days : r.freq === "week" ? [new Date(`${r.start}T00:00Z`).getUTCDay()] : [], want.days)) bad.push(`days ${r.days}≠${want.days}`);
  if (want.month_day !== undefined && r.month_day !== want.month_day) bad.push(`month_day ${r.month_day}≠${want.month_day}`);
  if (want.nth !== undefined && r.nth !== want.nth) bad.push(`nth ${r.nth}≠${want.nth}`);
  if (want.month !== undefined && r.month !== want.month) bad.push(`month ${r.month}≠${want.month}`);
  if (!sameSet(r.skip, want.skip ?? [])) bad.push(`skip ${r.skip}≠${want.skip ?? []}`);
  if ((want.until ?? null) !== r.until) bad.push(`until ${r.until}≠${want.until ?? null}`);
  if ((want.count ?? null) !== r.count) bad.push(`count ${r.count}≠${want.count ?? null}`);
  if (want.time && r.times[0] !== want.time) bad.push(`time ${r.times[0]}≠${want.time}`);
  return bad;
}

export function scoreFlex(c: FlexCase, out: FlexOut): { ok: boolean; problems: string[] } {
  const p: string[] = [];
  const e = c.expect;
  const rules = [...out.create_items.map((i) => i.repeat_rule), ...out.update_items.map((u) => u.repeat_rule)].filter((r): r is RepeatRule => Boolean(r));
  const intervals = [...out.create_items.map((i) => i.repeat_every_minutes), ...out.update_items.map((u) => u.repeat_every_minutes)].filter(Boolean);
  const payments = out.app_actions.filter((a) => a.kind === "daftar_payment");
  const withMoney = out.create_items.filter((i) => i.money);
  if (e.repeat) {
    if (!rules.length) p.push("no repeat rule");
    else {
      const bad = ruleMatches(rules[0]!, e.repeat);
      if (bad.length) p.push(...bad);
    }
    if (withMoney.length) p.push("made a bill/instalment");
  }
  if (e.interval) {
    if (rules.length) p.push("rule instead of a plain interval");
    if (!intervals.includes(e.interval)) p.push(`interval ${intervals}≠${e.interval}`);
  }
  if (e.payment) {
    const pay = payments[0];
    if (!pay) p.push("no part payment");
    else {
      if (!anyName(pay.person, e.payment.person)) p.push(`person ${pay.person}`);
      if (pay.amount !== e.payment.amount) p.push(`amount ${pay.amount}≠${e.payment.amount}`);
    }
    if (out.update_items.some((u) => u.status === "done") || out.app_actions.some((a) => a.kind === "daftar_settle")) p.push("settled the whole debt");
  }
  if (e.settle) {
    if (payments.length) p.push("part payment for a full payback");
    const settled = out.update_items.some((u) => u.status === "done") || out.app_actions.some((a) => a.kind === "daftar_settle" && anyName(a.person, e.settle!.person));
    if (!settled) p.push("not settled");
  }
  if (e.instalments) {
    const debt = out.create_items.find((i) => i.type === "debt" && i.debt);
    const card = out.app_actions.find((a) => a.kind === "daftar_add");
    const total = debt?.debt?.amount ?? card?.amount;
    const person = debt?.debt?.person ?? card?.person;
    if (!total) p.push("no debt recorded");
    else if (total !== e.instalments.total) p.push(`total ${total}≠${e.instalments.total}`);
    if (person && !anyName(person, e.instalments.person)) p.push(`person ${person}`);
    const inst = withMoney.find((i) => i.money?.kind === "instalment");
    if (!inst) p.push("no instalment reminder");
    else if (inst.repeat_rule?.count !== e.instalments.count || inst.repeat_rule?.freq !== "month") p.push(`instalments ${inst.repeat_rule?.count}×${inst.repeat_rule?.freq}≠${e.instalments.count}×month`);
  }
  if (e.bill) {
    const b = withMoney.find((i) => i.money?.kind === "bill");
    if (!b) p.push("no recurring bill");
    else {
      if (b.money!.amount !== e.bill.amount) p.push(`amount ${b.money!.amount}≠${e.bill.amount}`);
      const r = b.repeat_rule;
      if (!r || r.freq !== e.bill.freq) p.push(`freq ${r?.freq}≠${e.bill.freq}`);
      if (e.bill.month_day !== undefined && r?.month_day !== e.bill.month_day) p.push(`month_day ${r?.month_day}≠${e.bill.month_day}`);
      if ((e.bill.every ?? 1) !== (r?.every ?? 1)) p.push(`every ${r?.every}≠${e.bill.every ?? 1}`);
    }
    if (out.app_actions.some((a) => a.kind === "log_money")) p.push("logged it as spent today");
  }
  if (e.none) {
    if (rules.length) p.push("made a repeat rule");
    if (intervals.length) p.push("made a repeat");
    if (withMoney.length) p.push("made a bill/instalment");
    if (payments.length) p.push("made a part payment");
  }
  if (e.none_payment && payments.length) p.push("made a part payment");
  const gotDetails = [...out.create_items.flatMap((i) => i.details ?? []), ...out.update_items.flatMap((u) => u.details ?? [])];
  const turns = out.app_actions.filter((a) => a.kind === "rotate_chore");
  if (e.details) {
    for (const want of e.details) {
      const hit = gotDetails.find((d) => fold(d.value).replace(/\s+/g, " ").trim() === fold(want.value).replace(/\s+/g, " ").trim());
      if (!hit) p.push(`no detail «${want.value}»`);
      else if (KNOWN_KEYS.has(want.key) && hit.key !== want.key) p.push(`key ${hit.key}≠${want.key}`);
    }
    if (gotDetails.length > e.details.length) p.push(`extra details ${gotDetails.length - e.details.length}`);
    const open = c.open_items?.[0];
    if (open && !out.update_items.some((u) => u.id === open.id && u.details?.length)) p.push("not on the open plan");
    if (turns.length) p.push("made a rotation");
  }
  if (e.rotation) {
    const r = turns[0];
    if (!r) p.push("no rotation");
    else {
      const got = r.people ?? [];
      if (got.length !== e.rotation.people.length || !e.rotation.people.every((n) => got.some((g) => anyName(g, [n])))) p.push(`people ${got.join("|")}≠${e.rotation.people.join("|")}`);
      const rule = r.repeat_rule;
      if (e.rotation.freq && rule?.freq !== e.rotation.freq) p.push(`freq ${rule?.freq}≠${e.rotation.freq}`);
      if (e.rotation.days && !sameSet(rule?.days ?? [], e.rotation.days)) p.push(`days ${rule?.days}≠${e.rotation.days}`);
      if (e.rotation.title && !(r.title && (fold(r.title).includes(fold(e.rotation.title)) || fold(e.rotation.title).includes(fold(r.title))))) p.push(`title «${r.title}»≠«${e.rotation.title}»`);
    }
    if (rules.length || intervals.length) p.push("also made a repeating reminder");
  }
  if (e.none) {
    if (gotDetails.length) p.push("made details");
    if (turns.length) p.push("made a rotation");
  }
  const views = out.app_actions.filter((a) => a.kind === "show_view" || a.kind === "pin_view");
  const saves = out.app_actions.filter((a) => a.kind === "save_template");
  const uses = out.app_actions.filter((a) => a.kind === "use_template");
  const same = (a?: string | null, b?: string | null) => fold(a ?? "").replace(/^(?:ال|el |the )/, "").trim() === fold(b ?? "").replace(/^(?:ال|el |the )/, "").trim();
  if (e.view) {
    const v = views[0]?.view;
    if (!v) p.push("no view");
    else {
      if (v.subject !== e.view.subject) p.push(`subject ${v.subject}≠${e.view.subject}`);
      if (e.view.period && v.period !== e.view.period) p.push(`period ${v.period}≠${e.view.period}`);
      if (e.view.person ? !anyName(v.person, [e.view.person]) : v.person) p.push(`person ${v.person}≠${e.view.person ?? "-"}`);
      if (!same(v.section, e.view.section)) p.push(`section ${v.section}≠${e.view.section ?? "-"}`);
      if ((views[0]!.kind === "pin_view") !== e.view.pin) p.push(`pin ${views[0]!.kind === "pin_view"}≠${e.view.pin}`);
    }
    if (out.create_items.length || out.update_items.length) p.push("saved something for a question");
  }
  if (e.template_save) {
    const t = saves[0];
    if (!t) p.push("no template saved");
    else {
      if (!same(t.name, e.template_save.name)) p.push(`name «${t.name}»≠«${e.template_save.name}»`);
      const got = t.things ?? [];
      if (got.length !== e.template_save.items.length || !e.template_save.items.every((x, i) => same(got[i], x))) p.push(`items ${got.join("|")}≠${e.template_save.items.join("|")}`);
    }
    if (out.create_items.length) p.push("also made plans");
  }
  if (e.template_use) {
    const u = uses[0];
    if (!u) p.push("template not used");
    else if (!same(u.name, e.template_use.name)) p.push(`name «${u.name}»≠«${e.template_use.name}»`);
    if (out.create_items.length !== e.template_use.count) p.push(`made ${out.create_items.length}≠${e.template_use.count}`);
    if (e.template_use.time && !out.create_items.some((i) => (i.remind_at_local ?? i.due_at_local) === e.template_use!.time)) p.push(`time ${out.create_items[0]?.remind_at_local ?? out.create_items[0]?.due_at_local}≠${e.template_use.time}`);
  }
  if (e.none) {
    if (views.length) p.push("made a view");
    if (saves.length) p.push("saved a template");
    if (uses.length) p.push("used a template");
  }
  return { ok: p.length === 0, problems: p };
}
