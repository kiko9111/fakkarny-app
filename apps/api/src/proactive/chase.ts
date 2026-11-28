import { isAwake, localParts } from "../lib/time";
import type { ReplyLang } from "../pipeline/rules";

/**
 * Follow-ups for people WITHOUT the app (core-loop thread, 2026-11-28: "money and tasks between
 * family members that nobody has to chase"). Zaki never messages them itself (no WhatsApp bot,
 * owner decision): it tells the user, at a good moment, that a Daftar link or a task link is
 * still waiting, with the kind WhatsApp text ready to send from their own number. Pure: the tick
 * (tick.ts `sendChase`) loads the rows and writes the message.
 *
 * Reliable: every follow-up is a fixed step of its entry (resend after 1 and 3 days, nudge after
 * 7, 14 and 30 days of a confirmed debt, the evening a task is due), each step goes out once
 * (its client_id is `chase:<subject>`), a missed step is skipped rather than sent late in a pile,
 * and anything answered, paid or cancelled drops out because only open rows are loaded.
 * Well timed: 10:00-21:00 local inside waking hours, never during Friday prayer, never within 30
 * minutes of the user's own last message, at most one a local day.
 */

export const CHASE_FROM_HOUR = 10;
export const CHASE_UNTIL_HOUR = 21;
export const CHASE_QUIET_AFTER_USER_MIN = 30;
const H = 3600_000;
const D = 24 * H;

/** When each step of a follow-up is due, from its anchor (created, answered or due time). */
export const STEPS = {
  /** A link nobody answered yet: send it again. */
  unanswered: [{ step: "p1", after: 1 * D }, { step: "p2", after: 3 * D }],
  /** A debt they confirmed and still owe: a gentle nudge. */
  owed: [{ step: "c1", after: 7 * D }, { step: "c2", after: 14 * D }, { step: "c3", after: 30 * D }],
  /** A debt the user owes them: a reminder to the user. */
  iOwe: [{ step: "o1", after: 7 * D }, { step: "o2", after: 21 * D }],
  /** An accepted task with a time: once the time has passed and it is still open. */
  due: [{ step: "d1", after: 2 * H }],
  /** An accepted task with no time: after a few days. */
  undated: [{ step: "a1", after: 4 * D }],
} as const;

export interface ChaseDaftar {
  id: string;
  otherName: string;
  /** From the user's side. */
  direction: "owed_to_me" | "i_owe";
  amount: number;
  status: "pending" | "confirmed";
  createdAt: Date;
  respondedAt: Date | null;
}

export interface ChaseTask {
  id: string;
  otherName: string;
  title: string;
  status: "pending" | "accepted";
  dueAt: Date | null;
  createdAt: Date;
  respondedAt: Date | null;
}

export interface ChaseInput {
  now: Date;
  timezone: string;
  wakeTime: string;
  sleepTime: string;
  lastUserMessageAt: Date | null;
  daftar: ChaseDaftar[];
  tasks: ChaseTask[];
  /** Follow-ups already sent: their subjects ("daftar:<id>:c1") and times. */
  history: { subject: string; at: Date }[];
}

export type ChaseKind = "resend_daftar" | "nudge_debt" | "pay_debt" | "resend_task" | "nudge_task";

export interface Chase {
  subject: string;
  kind: ChaseKind;
  /** The entry or task id. */
  id: string;
}

/** Friday prayer, roughly 11:30-13:30 local: no money talk then. */
function prayerTime(now: Date, tz: string): boolean {
  const p = localParts(now, tz);
  const min = p.hour * 60 + p.minute;
  return p.weekday === 5 && min >= 11 * 60 + 30 && min < 13 * 60 + 30;
}

/** Can a follow-up go out at all right now? */
export function chaseWindow(input: Pick<ChaseInput, "now" | "timezone" | "wakeTime" | "sleepTime" | "lastUserMessageAt" | "history">): boolean {
  const { now, timezone: tz } = input;
  const hour = localParts(now, tz).hour;
  if (hour < CHASE_FROM_HOUR || hour >= CHASE_UNTIL_HOUR) return false;
  if (!isAwake(now, tz, input.wakeTime, input.sleepTime)) return false;
  if (prayerTime(now, tz)) return false;
  if (input.lastUserMessageAt && now.getTime() - input.lastUserMessageAt.getTime() < CHASE_QUIET_AFTER_USER_MIN * 60_000) return false;
  const today = localParts(now, tz);
  const sameDay = (d: Date) => {
    const p = localParts(d, tz);
    return p.year === today.year && p.month === today.month && p.day === today.day;
  };
  return !input.history.some((h) => sameDay(h.at));
}

/** The latest step whose time has passed and that was not sent; earlier missed steps are skipped. */
function dueStep(prefix: string, steps: readonly { step: string; after: number }[], anchor: Date, now: Date, sent: Set<string>): string | null {
  const passed = steps.filter((s) => now.getTime() >= anchor.getTime() + s.after);
  if (!passed.length) return null;
  const latest = passed[passed.length - 1]!;
  // Once a later step went out, an earlier one never does.
  const laterSent = steps.slice(steps.indexOf(latest)).some((s) => sent.has(`${prefix}:${s.step}`));
  if (laterSent) return null;
  return `${prefix}:${latest.step}`;
}

export function planChase(input: ChaseInput): Chase | null {
  if (!chaseWindow(input)) return null;
  const { now } = input;
  const sent = new Set(input.history.map((h) => h.subject));
  const found: (Chase & { rank: number; age: number })[] = [];
  for (const t of input.tasks) {
    const prefix = `linktask:${t.id}`;
    if (t.status === "pending") {
      const s = dueStep(prefix, STEPS.unanswered, t.createdAt, now, sent);
      if (s) found.push({ subject: s, kind: "resend_task", id: t.id, rank: 2, age: now.getTime() - t.createdAt.getTime() });
    } else if (t.dueAt) {
      const s = dueStep(prefix, STEPS.due, t.dueAt, now, sent);
      // Only while it is fresh: a task days overdue is the status check's business, not a nudge.
      if (s && now.getTime() - t.dueAt.getTime() < 2 * D) found.push({ subject: s, kind: "nudge_task", id: t.id, rank: 0, age: now.getTime() - t.dueAt.getTime() });
    } else {
      const s = dueStep(prefix, STEPS.undated, t.respondedAt ?? t.createdAt, now, sent);
      if (s) found.push({ subject: s, kind: "nudge_task", id: t.id, rank: 3, age: now.getTime() - t.createdAt.getTime() });
    }
  }
  for (const e of input.daftar) {
    const prefix = `daftar:${e.id}`;
    if (e.status === "pending") {
      const s = dueStep(prefix, STEPS.unanswered, e.createdAt, now, sent);
      if (s) found.push({ subject: s, kind: "resend_daftar", id: e.id, rank: 2, age: now.getTime() - e.createdAt.getTime() });
    } else if (e.direction === "owed_to_me") {
      const s = dueStep(prefix, STEPS.owed, e.respondedAt ?? e.createdAt, now, sent);
      if (s) found.push({ subject: s, kind: "nudge_debt", id: e.id, rank: 1, age: now.getTime() - e.createdAt.getTime() });
    } else {
      const s = dueStep(prefix, STEPS.iOwe, e.respondedAt ?? e.createdAt, now, sent);
      if (s) found.push({ subject: s, kind: "pay_debt", id: e.id, rank: 1, age: now.getTime() - e.createdAt.getTime() });
    }
  }
  const best = found.sort((a, b) => a.rank - b.rank || b.age - a.age)[0];
  return best ? { subject: best.subject, kind: best.kind, id: best.id } : null;
}

const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Zaki's line to the user. Warm, short, face-saving: the other person is never made to look bad. */
export function chaseLine(lang: ReplyLang, kind: ChaseKind, who: string, what: { amount?: number; title?: string; step: string }): string {
  const ar = lang === "arabic";
  switch (kind) {
    case "resend_daftar":
      return ar ? `${who} لسه ما فتحش لينك الـ${num(what.amount ?? 0)} 🙂 ممكن الرسالة ضاعت وسط الشات. أبعتهاله تاني؟` : `${who} hasn't opened the link for the ${num(what.amount ?? 0)} yet 🙂 It may have got lost in the chat. Send it again?`;
    case "nudge_debt":
      return what.step === "c1"
        ? ar ? `عدّى أسبوع على الـ${num(what.amount ?? 0)} اللي عند ${who}. لو حابب، كتبتلك رسالة لطيفة تفكّره من غير إحراج 👇` : `It's been a week since ${who} confirmed the ${num(what.amount ?? 0)}. If you like, here's a friendly reminder you can send, no awkwardness 👇`
        : ar ? `الـ${num(what.amount ?? 0)} اللي عند ${who} لسه مفتوحة. أبعتله تذكير خفيف؟` : `The ${num(what.amount ?? 0)} with ${who} is still open. Send a light reminder?`;
    case "pay_debt":
      return ar ? `فكرة صغيرة: لسه عليك ${num(what.amount ?? 0)} لـ${who}. لو دفعتهم قولّي وأنا أقفلها ✅` : `A small reminder: you still owe ${who} ${num(what.amount ?? 0)}. Tell me once it's paid and I'll close it ✅`;
    case "resend_task":
      return ar ? `${who} لسه ما ردّش على «${what.title}». أبعتله اللينك تاني؟` : `${who} hasn't answered “${what.title}” yet. Send the link again?`;
    case "nudge_task":
      return what.step === "d1"
        ? ar ? `معاد «${what.title}» عدّى ولسه ${who} ما علّمهاش خلصت. أبعتله تذكير؟` : `“${what.title}” was due and ${who} hasn't marked it done yet. Send a reminder?`
        : ar ? `${who} وافق على «${what.title}» من كام يوم. أبعتله تذكير خفيف؟` : `${who} said yes to “${what.title}” a few days ago. Send a light reminder?`;
  }
}

/** The card's button: opens WhatsApp with the text ready, from the user's own number. */
export const chaseButton = (lang: ReplyLang, kind: ChaseKind) => (kind === "pay_debt" ? (lang === "arabic" ? "افتح الدفتر" : "Open the Daftar") : lang === "arabic" ? "ابعتها واتساب" : "Send on WhatsApp");
export const whatsappRoute = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export const chaseClientId = (subject: string) => `chase:${subject}`;
export const chaseSubjectOf = (clientId: string | null) => (clientId?.startsWith("chase:") ? clientId.slice(6) : null);
