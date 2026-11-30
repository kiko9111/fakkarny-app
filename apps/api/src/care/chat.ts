import { MARK_WITHIN_HOURS } from "@fakkarni/shared";
import type { PrismaClient, User } from "../generated/prisma/client";
import type { Notice } from "../proactive/notify";
import { langOf } from "../tasks/store";
import { localParts } from "../lib/time";
import { canMark, CARD, clock, slotsBetween } from "./rules";
import { isSlot, markDose, visibleMeds } from "./store";

/** "Taken" on a reminder or a missed line, by tap or a plain chat yes. Marking twice is harmless. */
export async function answerDoseCard(prisma: PrismaClient, user: User, medId: string, dueAt: Date, now: Date): Promise<{ ok: boolean; label: string; notices: Notice[] }> {
  const lang = langOf(user);
  const med = await prisma.careMed.findFirst({ where: { id: medId, ...visibleMeds(user.id) } });
  if (!med || !isSlot(med, dueAt, now)) return { ok: false, label: CARD.gone(lang), notices: [] };
  if (!canMark(dueAt, now, MARK_WITHIN_HOURS)) return { ok: false, label: CARD.late(lang), notices: [] };
  const p = localParts(dueAt, med.timeZone);
  const time = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  const notices = await markDose(prisma, med, dueAt, "taken", { id: user.id, name: user.name }, time, now);
  return { ok: true, label: CARD.done(lang), notices };
}

// ---------- "بابا خد الأملور" / "dad took his pill": a dose marked from the chat, by rules ----------

const TOOK = /(?<![\p{L}])(?:خد|خدت|اخد|اخدت|واخد|خدنا|5ad|5adet|5adt|a5ad|a5adt|took|taken|has taken|had|اديت|اديته|اديتها|اديتله|اديتلها|اديتهوله|اديتهاله|ادتله|ادته|edet|edeet|edetlo|edetha|gave|given)(?![\p{L}])/iu;
const MED_WORD = /(?<![\p{L}])(?:دوا|الدوا|دواه|دواها|علاجه|علاجها|العلاج|حبايه|الحبايه|برشامه|البرشامه|حقنه|الحقنه|dawa|el dawa|dawah|pill|pills|meds|medicine|medication|tablet|his dose|her dose)(?![\p{L}])/iu;
const NOT_DONE = /[?؟]|(?<![\p{L}])(?:هل|did|didn'?t|not|مخدش|ماخدش|مخدتش|ماخدتش|لسه|نسي|نسيت|هياخد|هاخد|هتاخد|ha5od|haya5od|will|should|لازم|محتاج|فكرني|remind)(?![\p{L}])/iu;
const PEOPLE: Record<string, string[]> = {
  dad: ["بابا", "ابويا", "والدي", "baba", "dad", "father", "my dad"],
  mom: ["ماما", "امي", "والدتي", "mama", "mom", "mother", "my mom"],
  grandma: ["تيتا", "جدتي", "teta", "grandma"],
  grandpa: ["جدو", "جدي", "gedo", "grandpa"],
};
const fold = (s: string) => s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْـ]/g, "");
const groupOf = (s: string) => Object.keys(PEOPLE).find((k) => PEOPLE[k]!.some((w) => new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "iu").test(fold(s))));

// "baba 5ad el amlor": a medicine typed in Latin letters is matched on its consonants.
const LATIN: [RegExp, string][] = [[/kh|5/g, "خ"], [/sh/g, "ش"], [/gh/g, "غ"], [/th/g, "ث"], [/b|p/g, "ب"], [/t/g, "ت"], [/g|j/g, "ج"], [/7/g, "ح"], [/d/g, "د"], [/z/g, "ز"], [/r/g, "ر"], [/s|c/g, "س"], [/3/g, "ع"], [/f|v/g, "ف"], [/2|q/g, "ق"], [/k/g, "ك"], [/l/g, "ل"], [/m/g, "م"], [/n/g, "ن"], [/h/g, "ه"], [/[aeiouwyx]/g, ""]];
const skeletonLatin = (w: string) => LATIN.reduce((s, [r, v]) => s.replace(r, v), w).replace(/[^\p{Script=Arabic}]/gu, "");
const skeletonArabic = (w: string) => w.replace(/^ال/, "").replace(/[اويىءئؤ]/g, "").replace(/ه$/, "").replace(/ط/g, "ت").replace(/ص/g, "س").replace(/ض|ظ|ذ/g, "د").replace(/ك/g, "ك");

export interface MedPick {
  id: string;
  name: string;
  personName: string;
}

/** Which medicine a "took" message means, or null when it isn't one (pure). */
export function matchDoseTaken(text: string, meds: readonly MedPick[]): MedPick | null {
  const t = fold(text);
  if (!TOOK.test(t) || NOT_DONE.test(t) || /\d{3,}/.test(t) || t.split(/\s+/).length > 10 || !meds.length) return null;
  const latin = t.split(/\s+/).map((w) => w.replace(/^el/, "")).filter((w) => /^[a-z0-9]{4,}$/.test(w)).map(skeletonLatin);
  const byName = meds.filter((m) => fold(m.name).split(/\s+/).some((w) => (w.length > 2 && t.includes(w)) || (skeletonArabic(w).length >= 3 && latin.includes(skeletonArabic(w)))));
  if (byName.length === 1) return byName[0]!;
  if (!MED_WORD.test(t)) return null;
  const who = groupOf(t);
  const byPerson = who ? meds.filter((m) => groupOf(m.personName) === who || fold(t).includes(fold(m.personName))) : meds;
  return byPerson.length >= 1 ? byPerson[0]! : null;
}

/** The dose a "took it" message answers: the latest one whose time came and isn't marked, else the next within an hour. */
export function doseToMark(slots: readonly { dueAt: Date; marked: boolean }[], now: Date): Date | null {
  const open = slots.filter((s) => !s.marked && canMark(s.dueAt, now, MARK_WITHIN_HOURS));
  const past = open.filter((s) => s.dueAt <= now).sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime());
  if (past[0]) return past[0].dueAt;
  return open.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0]?.dueAt ?? null;
}

const LINE = {
  ar: (person: string, name: string, time: string) => `تمام، علّمت دوا ${person} بتاع ${time} (${name}) إنه اتاخد ✅`,
  en: (person: string, name: string, time: string) => `Done: ${person}'s ${time} ${name} is marked as taken ✅`,
  none: { ar: "مفيش جرعة مستنية دلوقتي أعلّمها 🌿", en: "There's no dose waiting to be marked right now 🌿" },
};

export async function careFastPath(prisma: PrismaClient, user: User, text: string, lang: "arabic" | "english", now: Date): Promise<{ text: string; notices: Notice[] } | null> {
  if (!TOOK.test(fold(text))) return null;
  const meds = await prisma.careMed.findMany({ where: { active: true, ...visibleMeds(user.id) }, select: { id: true, name: true, personName: true, personUserId: true, circleId: true, times: true, timeZone: true }, take: 30 });
  const med = matchDoseTaken(text, meds);
  if (!med) return null;
  const row = meds.find((m) => m.id === med.id)!;
  const from = new Date(now.getTime() - MARK_WITHIN_HOURS * 3_600_000);
  const slots = slotsBetween(row.times, row.timeZone, from, new Date(now.getTime() + 3_600_000));
  const marks = await prisma.careDose.findMany({ where: { medId: row.id, dueAt: { gte: from }, status: { not: null } }, select: { dueAt: true } });
  const done = new Set(marks.map((m) => m.dueAt.getTime()));
  const l = lang === "english" ? "en" : "ar";
  const dueAt = doseToMark(slots.map((s) => ({ dueAt: s.dueAt, marked: done.has(s.dueAt.getTime()) })), now);
  if (!dueAt) return { text: LINE.none[l], notices: [] };
  const p = localParts(dueAt, row.timeZone);
  const time = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  const notices = await markDose(prisma, row, dueAt, "taken", { id: user.id, name: user.name }, time, now);
  return { text: LINE[l](row.personName, row.name, clock(l, time)), notices };
}
