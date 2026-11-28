/**
 * Scoring for evals/flex (step 1 of "every feature fully flexible", 2026-11-28): did one message
 * build the right repeat rule, part payment, instalments or recurring bill, and nothing of the
 * kind for look-alikes? Pure: flex.ts feeds it the actions after the conversation's flex step.
 */
import type { AppAction, CreateItemAction, RepeatRule, UpdateItemAction } from "@fakkarni/shared";
import { mentions } from "../apps/api/src/pipeline/flex";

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
  };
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
  return { ok: p.length === 0, problems: p };
}
