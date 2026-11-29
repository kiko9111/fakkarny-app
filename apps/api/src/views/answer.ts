import { addDays, currencyOf, swapCurrencyWords, type SavedView } from "@fakkarni/shared";
import type { PrismaClient, User } from "../generated/prisma/client";
import { foldName, matchByName } from "../chat/cards";
import { localToUtc, toLocalIso } from "../lib/time";
import { mentions } from "../pipeline/flex";

/**
 * Views in words (step 3 of "every feature fully flexible", 2026-11-28): the answer to "وريني مصاريف
 * الأكل الشهر ده" or "what does Omar owe me", worked out by code from the user's own rows, never by the
 * model. Used for a chat answer and for each view pinned on Today (GET /views).
 */

export type Lang = "ar" | "en";

export interface ViewResult {
  /** Short name ("الأكل · الشهر ده"). */
  label: string;
  /** The answer in a few words ("1,250 جنيه"). */
  value: string;
  /** One or two sentences for the chat. */
  lines: string[];
  route: string;
}

const num = (n: number) => Math.round(n * 100) / 100 === Math.round(n) ? Math.round(n).toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 });

const PERIOD_WORD: Record<NonNullable<SavedView["period"]>, Record<Lang, string>> = {
  today: { ar: "النهارده", en: "today" },
  tomorrow: { ar: "بكره", en: "tomorrow" },
  week: { ar: "الأسبوع ده", en: "this week" },
  month: { ar: "الشهر ده", en: "this month" },
  last_month: { ar: "الشهر اللي فات", en: "last month" },
};

const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
function nextMonth(day: string): string {
  const y = +day.slice(0, 4);
  const m = +day.slice(5, 7);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
function prevMonth(day: string): string {
  const y = +day.slice(0, 4);
  const m = +day.slice(5, 7);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}

/** [from, to) in UTC for a period, in the user's local days. Spending looks back; plans look ahead. */
export function rangeOf(period: SavedView["period"], subject: SavedView["subject"], now: Date, tz: string): { from: Date; to: Date } {
  const today = toLocalIso(now, tz).slice(0, 10);
  const at = (day: string) => localToUtc(`${day}T00:00`, tz);
  const p = period ?? (subject === "spending" ? "month" : "week");
  switch (p) {
    case "today":
      return { from: subject === "plans" ? now : at(today), to: at(addDays(today, 1)) };
    case "tomorrow":
      return { from: at(addDays(today, 1)), to: at(addDays(today, 2)) };
    case "week":
      return subject === "spending" ? { from: at(addDays(today, -6)), to: at(addDays(today, 1)) } : { from: now, to: at(addDays(today, 7)) };
    case "month":
      return subject === "spending" ? { from: at(monthStart(today)), to: at(nextMonth(today)) } : { from: now, to: at(nextMonth(today)) };
    case "last_month":
      return { from: at(prevMonth(today)), to: at(monthStart(today)) };
  }
}

const said = (lang: Lang, ar: string, en: string) => (lang === "en" ? en : ar);

export async function answerView(prisma: PrismaClient, user: Pick<User, "id" | "timezone" | "city">, view: SavedView, now: Date, lang: Lang): Promise<ViewResult> {
  const out = await answer(prisma, user, view, now, lang);
  const cur = currencyOf(user.city);
  return { ...out, value: swapCurrencyWords(out.value, cur), lines: out.lines.map((l) => swapCurrencyWords(l, cur)) };
}

async function answer(prisma: PrismaClient, user: Pick<User, "id" | "timezone">, view: SavedView, now: Date, lang: Lang): Promise<ViewResult> {
  const pw = PERIOD_WORD[view.period ?? (view.subject === "spending" ? "month" : "week")][lang];
  const egp = lang === "en" ? "EGP" : "جنيه";
  switch (view.subject) {
    case "spending": {
      const { from, to } = rangeOf(view.period, "spending", now, user.timezone);
      const sections = await prisma.moneySection.findMany({
        where: { kind: "expense", OR: [{ ownerId: user.id, circleId: null }, { circle: { members: { some: { userId: user.id } } } }] },
        select: { id: true, name: true },
      });
      const section = view.section ? matchByName(sections, view.section, (s) => [s.name]) : null;
      if (view.section && !section) {
        return { label: `${view.section} · ${pw}`, value: "—", lines: [said(lang, `مالقيتش قسم اسمه «${view.section}» في الدفتر.`, `I couldn't find a section called «${view.section}» in the Daftar.`)], route: "/money?part=spending" };
      }
      const ids = section ? [section.id] : sections.map((s) => s.id);
      const sum = ids.length ? await prisma.moneyEntry.aggregate({ where: { sectionId: { in: ids }, userId: user.id, at: { gte: from, lt: to } }, _sum: { amount: true }, _count: true }) : { _sum: { amount: null }, _count: 0 };
      const total = Number(sum._sum.amount ?? 0);
      const name = section?.name ?? said(lang, "مصاريفك", "Spending");
      const value = `${num(total)} ${egp}`;
      const line = section
        ? said(lang, `صرفت على «${section.name}» ${pw}: ${value}.`, `You spent ${value} on «${section.name}» ${pw}.`)
        : said(lang, `صرفت ${pw}: ${value}.`, `You spent ${value} ${pw}.`);
      return { label: `${name} · ${pw}`, value, lines: [line], route: section ? `/money/${section.id}` : "/money?part=spending" };
    }
    case "debts": {
      const person = view.person ?? "";
      const [entries, items] = await Promise.all([
        prisma.daftarEntry.findMany({
          where: { status: { in: ["pending", "confirmed"] }, OR: [{ creatorId: user.id }, { otherUserId: user.id }] },
          select: { creatorId: true, otherName: true, direction: true, amount: true, paid: true, creator: { select: { name: true } }, other: { select: { name: true } } },
        }),
        prisma.item.findMany({ where: { userId: user.id, type: "debt", status: "open" }, select: { debtPerson: true, debtAmount: true, debtDirection: true } }),
      ]);
      let net = 0;
      let found = 0;
      for (const e of entries) {
        const mine = e.creatorId === user.id;
        const who = mine ? e.otherName : (e.creator.name ?? "");
        if (!who || !(mentions(who, person) || mentions(person, who))) continue;
        const left = Number(e.amount) - Number(e.paid);
        const toMe = mine ? e.direction === "owed_to_me" : e.direction === "i_owe";
        net += toMe ? left : -left;
        found++;
      }
      for (const i of items) {
        if (!i.debtPerson || !(mentions(i.debtPerson, person) || mentions(person, i.debtPerson))) continue;
        const left = Number(i.debtAmount ?? 0);
        net += i.debtDirection === "i_owe" ? -left : left;
        found++;
      }
      const value = net === 0 ? said(lang, "خالصين", "Even") : `${num(Math.abs(net))} ${egp}`;
      const line = !found
        ? said(lang, `مفيش حساب مفتوح مع ${person} 👌`, `Nothing open with ${person} 👌`)
        : net > 0
          ? said(lang, `${person} عليه ليك ${value}.`, `${person} owes you ${value}.`)
          : net < 0
            ? said(lang, `عليك لـ${person} ${value}.`, `You owe ${person} ${value}.`)
            : said(lang, `إنت و${person} خالصين 👌`, `You and ${person} are even 👌`);
      const label = net >= 0 ? said(lang, `${person} عليه`, `${person} owes you`) : said(lang, `عليك لـ${person}`, `You owe ${person}`);
      return { label, value: found ? (net > 0 ? `+${value}` : net < 0 ? `−${value}` : value) : said(lang, "خالصين", "Even"), lines: [line], route: "/money?part=people" };
    }
    case "plans": {
      const { from, to } = rangeOf(view.period, "plans", now, user.timezone);
      const items = await prisma.item.findMany({
        where: { userId: user.id, status: "open", type: { in: ["reminder", "task"] }, OR: [{ remindAt: { gte: from, lt: to } }, { remindAt: null, dueAt: { gte: from, lt: to } }] },
        select: { title: true, remindAt: true, dueAt: true },
        orderBy: [{ remindAt: "asc" }, { dueAt: "asc" }],
        take: 50,
      });
      const sorted = items.map((i) => ({ title: i.title, at: (i.remindAt ?? i.dueAt)! })).sort((a, b) => a.at.getTime() - b.at.getTime());
      const value = said(lang, `${sorted.length} ${sorted.length === 1 ? "ميعاد" : "مواعيد"}`, `${sorted.length} plan${sorted.length === 1 ? "" : "s"}`);
      const first = sorted.slice(0, 3).map((i) => {
        const local = toLocalIso(i.at, user.timezone);
        const time = view.period === "today" || view.period === "tomorrow" ? local.slice(11, 16) : new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-EG-u-nu-latn", { weekday: "short", timeZone: user.timezone }).format(i.at) + " " + local.slice(11, 16);
        return `${i.title} (${time})`;
      });
      const lines = !sorted.length
        ? [said(lang, `مفيش مواعيد ${pw} 🌿`, `Nothing planned ${pw} 🌿`)]
        : [said(lang, `${pw} عندك ${value}: ${first.join("، ")}${sorted.length > 3 ? "…" : "."}`, `${pw[0]!.toUpperCase()}${pw.slice(1)} you have ${value}: ${first.join(", ")}${sorted.length > 3 ? "…" : "."}`)];
      return { label: said(lang, `مواعيد ${pw}`, `Plans ${pw}`), value, lines, route: "/upcoming" };
    }
    case "tasks": {
      if (view.person) {
        const tasks = await prisma.circleTask.findMany({
          where: { assignerId: user.id, status: { in: ["pending", "accepted"] } },
          select: { title: true, status: true, circleId: true, assignee: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 100,
        });
        const theirs = tasks.filter((t) => t.assignee.name && (mentions(t.assignee.name, view.person!) || mentions(view.person!, t.assignee.name)));
        const waiting = theirs.filter((t) => t.status === "pending").length;
        const value = said(lang, `${theirs.length} ${theirs.length === 1 ? "مهمة" : "مهام"}`, `${theirs.length} task${theirs.length === 1 ? "" : "s"}`);
        const titles = theirs.slice(0, 3).map((t) => t.title);
        const lines = !theirs.length
          ? [said(lang, `مفيش مهام مفتوحة طلبتها من ${view.person}.`, `No open tasks you gave ${view.person}.`)]
          : [said(lang, `طلبت من ${view.person} ${value}: ${titles.join("، ")}${theirs.length > 3 ? "…" : "."}${waiting ? ` (${waiting} لسه مستنية رد)` : ""}`, `You gave ${view.person} ${value}: ${titles.join(", ")}${theirs.length > 3 ? "…" : "."}${waiting ? ` (${waiting} not answered yet)` : ""}`)];
        return { label: said(lang, `مهام ${view.person}`, `${view.person}'s tasks`), value, lines, route: theirs[0] ? `/circle/tasks?id=${theirs[0].circleId}` : "/circles" };
      }
      const mine = await prisma.circleTask.findMany({ where: { assigneeId: user.id, status: { in: ["pending", "accepted"] } }, select: { title: true, status: true }, orderBy: { createdAt: "desc" }, take: 100 });
      const asked = mine.filter((t) => t.status === "pending").length;
      const value = said(lang, `${mine.length} ${mine.length === 1 ? "مهمة" : "مهام"}`, `${mine.length} task${mine.length === 1 ? "" : "s"}`);
      const lines = !mine.length
        ? [said(lang, "مفيش مهام عليك دلوقتي 🌿", "No tasks waiting for you 🌿")]
        : [said(lang, `عليك ${value}: ${mine.slice(0, 3).map((t) => t.title).join("، ")}${mine.length > 3 ? "…" : "."}${asked ? ` (${asked} مستنية ردك)` : ""}`, `You have ${value}: ${mine.slice(0, 3).map((t) => t.title).join(", ")}${mine.length > 3 ? "…" : "."}${asked ? ` (${asked} waiting for your answer)` : ""}`)];
      return { label: said(lang, "مهامي", "My tasks"), value, lines, route: "/today" };
    }
    case "lists": {
      const lists = await prisma.houseList.findMany({
        where: { OR: [{ ownerId: user.id, circleId: null }, { circle: { members: { some: { userId: user.id } } } }] },
        select: { id: true, name: true, items: { where: { doneAt: null }, select: { title: true }, orderBy: { createdAt: "asc" }, take: 30 } },
        orderBy: { updatedAt: "desc" },
      });
      const list = lists.find((l) => l.items.length) ?? lists[0];
      if (!list) return { label: said(lang, "القايمة", "The list"), value: "0", lines: [said(lang, "لسه مفيش قايمة. قولي «ضيف بيض للقايمة» وأعملها.", "No list yet. Say «add eggs to the list» and I'll start one.")], route: "/list" };
      const open = list.items;
      const value = said(lang, `${open.length} ${open.length === 1 ? "حاجة" : "حاجات"}`, `${open.length} thing${open.length === 1 ? "" : "s"}`);
      const lines = !open.length
        ? [said(lang, `«${list.name}» فاضية 👌`, `«${list.name}» is empty 👌`)]
        : [said(lang, `في «${list.name}»: ${open.slice(0, 8).map((i) => i.title).join("، ")}${open.length > 8 ? "…" : "."}`, `On «${list.name}»: ${open.slice(0, 8).map((i) => i.title).join(", ")}${open.length > 8 ? "…" : "."}`)];
      return { label: list.name, value, lines, route: `/list/${list.id}` };
    }
  }
}

export const viewKey = (v: SavedView) => [v.subject, v.period ?? "", foldName(v.person ?? ""), foldName(v.section ?? "")].join("|");
