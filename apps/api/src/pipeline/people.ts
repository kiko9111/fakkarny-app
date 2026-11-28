/**
 * What Zaki knows about each person the user deals with, gathered from what is already stored
 * (Daftar debts, debts paid back, tasks asked of them, circles, memories) so the friend uses it
 * without being asked: "كده خالد عليه ٢٠٠٠ في المجموع", "رانيا لسه ما ردتش على طلب الدوا".
 * Core-loop thread, 2026-11-28 ("make Zaki deeper, not bigger"). Pure: no queries here.
 */
import type { Item, Memory } from "../generated/prisma/client";
import type { AppData } from "../chat/actions";
import { toLocalIso } from "../lib/time";

export interface PersonFacts {
  name: string;
  circles: string[];
  /** Open money, both ways (Daftar entries and debt notes added together). */
  owesUser: number;
  userOwes: number;
  /** Debts with them that were closed in the last 180 days, and how long they took. */
  paidBack: number;
  avgDaysToPay: number | null;
  /** Jobs the user asked of them, still open; and ones they asked of the user. */
  askedOf: { title: string; status: string; due: string | null }[];
  askedBy: { title: string; due: string | null }[];
  memories: string[];
  /** Named in the recent chat: these come first. */
  mentioned: boolean;
}

export const MAX_PEOPLE = 12;

/** Same person across spellings: case, Arabic letter forms, a leading "ال", spaces. */
export function personKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

interface Input {
  userId: string;
  tz: string;
  now: Date;
  openItems: Pick<Item, "type" | "status" | "debtPerson" | "debtAmount" | "debtDirection">[];
  closedDebts: Pick<Item, "debtPerson" | "createdAt" | "doneAt">[];
  app?: AppData;
  memories: Pick<Memory, "subject" | "content">[];
  recentText: string;
}

export function buildPeople(input: Input): PersonFacts[] {
  const byKey = new Map<string, PersonFacts>();
  const get = (name: string | null | undefined): PersonFacts | null => {
    const n = name?.trim();
    if (!n) return null;
    const k = personKey(n);
    let p = byKey.get(k);
    if (!p) {
      p = { name: n, circles: [], owesUser: 0, userOwes: 0, paidBack: 0, avgDaysToPay: null, askedOf: [], askedBy: [], memories: [], mentioned: false };
      byKey.set(k, p);
    }
    return p;
  };
  for (const c of input.app?.circles ?? []) for (const m of c.members) if (m.userId !== input.userId) get(m.name)?.circles.push(c.name);
  for (const i of input.openItems) {
    if (i.type !== "debt" || i.status !== "open") continue;
    const p = get(i.debtPerson);
    if (!p) continue;
    const amount = Number(i.debtAmount ?? 0);
    if (i.debtDirection === "i_owe") p.userOwes += amount;
    else p.owesUser += amount;
  }
  const n = input.app?.numbers;
  for (const e of n?.daftar ?? []) {
    if (e.status === "settled" || e.status === "cancelled") continue;
    const mine = e.creatorId === input.userId;
    const p = get(mine ? e.otherName : e.creator?.name);
    if (!p) continue;
    const owedToUser = mine ? e.direction === "owed_to_me" : e.direction === "i_owe";
    const left = Number(e.amount) - Number(e.paid ?? 0);
    if (owedToUser) p.owesUser += left;
    else p.userOwes += left;
  }
  const days = new Map<PersonFacts, number[]>();
  for (const d of input.closedDebts) {
    const p = get(d.debtPerson);
    if (!p || !d.doneAt) continue;
    p.paidBack++;
    days.set(p, [...(days.get(p) ?? []), Math.max(0, (d.doneAt.getTime() - d.createdAt.getTime()) / 86_400_000)]);
  }
  for (const [p, ds] of days) p.avgDaysToPay = Math.round(ds.reduce((a, b) => a + b, 0) / ds.length);
  const due = (d: Date | null) => (d ? toLocalIso(d, input.tz).slice(0, 16) : null);
  for (const t of n?.tasks ?? []) {
    if (t.status === "done" || t.status === "cancelled" || t.status === "declined") continue;
    if (t.assignerId === input.userId) get(t.assignee?.name)?.askedOf.push({ title: t.title, status: t.status, due: due(t.dueAt) });
    else if (t.assigneeId === input.userId) get(t.assigner?.name)?.askedBy.push({ title: t.title, due: due(t.dueAt) });
  }
  // A memory belongs to a person when its subject names them ("Omar is her son").
  for (const m of input.memories) {
    const k = personKey(m.subject);
    for (const [pk, p] of byKey) if (pk.length >= 2 && (k === pk || k.split(" ").includes(pk))) p.memories.push(m.content);
  }
  const recent = personKey(input.recentText);
  for (const [k, p] of byKey) p.mentioned = k.length >= 2 && recent.includes(k);
  const weight = (p: PersonFacts) => (p.mentioned ? 100 : 0) + (p.owesUser || p.userOwes ? 10 : 0) + p.askedOf.length * 3 + p.askedBy.length * 3 + p.memories.length + (p.circles.length ? 1 : 0);
  return [...byKey.values()]
    .filter((p) => p.owesUser || p.userOwes || p.paidBack || p.askedOf.length || p.askedBy.length || p.memories.length || p.circles.length)
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, MAX_PEOPLE);
}

const money = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** The PEOPLE block of the model's context: one line a person, facts only. */
export function describePeople(people: PersonFacts[]): string[] {
  if (!people.length) return [];
  const lines = ["", "PEOPLE (what you know about each person; use it without being asked when they come up, in a few words, never as a report):"];
  for (const p of people) {
    const bits: string[] = [];
    if (p.circles.length) bits.push(`in ${p.circles.map((c) => `«${c}»`).join(", ")}`);
    const net = p.owesUser - p.userOwes;
    if (p.owesUser || p.userOwes) bits.push(net > 0 ? `owes the user ${money(net)} in all` : net < 0 ? `the user owes them ${money(-net)} in all` : "even (debts both ways cancel out)");
    if (p.paidBack) bits.push(`paid back ${p.paidBack} debt${p.paidBack === 1 ? "" : "s"} lately${p.avgDaysToPay !== null ? `, after ~${p.avgDaysToPay} days on average` : ""}`);
    if (p.askedOf.length) bits.push(`asked by the user: ${p.askedOf.map((t) => `«${t.title}» (${t.status === "pending" ? "no answer yet" : "accepted"}${t.due ? `, due ${t.due}` : ""})`).join(", ")}`);
    if (p.askedBy.length) bits.push(`asked the user: ${p.askedBy.map((t) => `«${t.title}»${t.due ? ` (due ${t.due})` : ""}`).join(", ")}`);
    if (p.memories.length) bits.push(`you know: ${p.memories.slice(0, 3).join("; ")}`);
    lines.push(`- ${p.name}: ${bits.join("; ")}`);
  }
  return lines;
}

/** What a person owes in all once this turn's new debt is added: for the code's own reply. */
export function runningTotal(people: PersonFacts[], person: string, amount: number, direction: "owed_to_me" | "i_owe"): number | null {
  const p = people.find((x) => personKey(x.name) === personKey(person));
  if (!p || (!p.owesUser && !p.userOwes)) return null;
  const net = p.owesUser - p.userOwes + (direction === "owed_to_me" ? amount : -amount);
  return net;
}
