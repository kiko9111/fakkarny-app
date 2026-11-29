/**
 * Prompt coach (kareem, 2026-11-29: "after every input and output: how could I have asked Zaki
 * better? Not only clearer, but for far better results"). After a turn, the phone may show one
 * stronger way to say what the user just said: the same words plus what makes Zaki do much more
 * with it (a time so nothing is asked, a repeat so it is set once, a place, a payback day so Zaki
 * follows up, the section a spend belongs to, a deadline for the person asked).
 *
 * Pure code, no AI call. Every tip is checked: the stronger message is read again by the same rule
 * engine (understand) and is shown only when that engine then does the extra thing with nothing
 * left to ask. When there is no such upgrade (small talk, questions, answers to Zaki's question,
 * forwarded text, a message already complete) the coach stays quiet.
 */
import { FORWARD_MARK } from "./forward";
import { parseRepeat } from "./repeat-rule";
import { fold, understand, type Script, type UnderstandInput, type Understood } from "./understand";

export const TIP_KINDS = ["time", "repeat", "place", "payback", "amount", "section", "deadline"] as const;
export type TipKind = (typeof TIP_KINDS)[number];

export interface Tip {
  kind: TipKind;
  /** The stronger message, in the user's own script. */
  better: string;
}

export interface CoachInput extends UnderstandInput {
  /** Kinds the user already knows (used them, or saw them enough): never suggested. */
  skip?: readonly TipKind[];
}

/** Longer messages are stories or pasted text: no tip. */
const MAX_CHARS = 240;

type Clauses = Record<"arabic" | "franco" | "english", string>;
const CLAUSE: Record<string, Clauses> = {
  time: { arabic: "بكرة الساعة 5 العصر", franco: "bokra el sa3a 5", english: "tomorrow at 5pm" },
  weekly: { arabic: "كل جمعة الساعة 7 بالليل", franco: "kol gom3a el sa3a 7 bel leil", english: "every Friday at 7pm" },
  daily: { arabic: "كل يوم الساعة 9 الصبح", franco: "kol yom el sa3a 9 el sob7", english: "every day at 9am" },
  monthly: { arabic: "يوم 1 كل شهر الساعة 10 الصبح", franco: "yom 1 kol shahr el sa3a 10 el sob7", english: "on the 1st of every month at 10am" },
  everyWeek: { arabic: "كل أسبوع", franco: "kol esbo3", english: "every week" },
  place: { arabic: "لما أوصل السوبر ماركت", franco: "lama awsal el supermarket", english: "when I get to the supermarket" },
  // The day a debt is paid back, worded by who pays: they pay me / I pay them / not known yet.
  paidToMe: { arabic: "ويرجعهم يوم الخميس", franco: "w yerga3hom yom el khamis", english: "by Thursday" },
  iPay: { arabic: "هرجعهم يوم الخميس", franco: "harga3hom yom el khamis", english: "by Thursday" },
  byDay: { arabic: "لحد يوم الخميس", franco: "le7ad yom el khamis", english: "by Thursday" },
  spend: { arabic: "200", franco: "200", english: "200" },
  deadline: { arabic: "بكرة الساعة 6", franco: "bokra el sa3a 6", english: "tomorrow at 6pm" },
};
const ON: Clauses = { arabic: "على", franco: "3ala", english: "on" };

// What a plan is about decides the upgrade that helps most.
const DAILY = /دوا|دواء|علاج|برشام|مية|ميه|مياه|dawa|medicine|meds|pills?|water|maya|mayya|vitamin|فيتامين/iu;
const MONTHLY = /ايجار|إيجار|فاتوره|فاتورة|كهربا|كهرباء|النت|انترنت|قسط|egar|rent|bill|electricity|internet|kahraba|2est/iu;
const WEEKLY = /اكلم|أكلم|كلم|ازور|أزور|call|visit|akalem|aklem|azor|azoor|ماما|بابا|تيتا|جدو|mama|baba|mom|dad|grandma|gym|جيم|تمرين/iu;
/** Plans that come back on their own: worth setting once with a repeat. */
const RECURS = /اكلم|أكلم|كلم|ازور|أزور|call|visit|akalem|aklem|azor|azoor|gym|جيم|تمرين/iu;
const FAMILY = /ماما|بابا|تيتا|جدو|جدتي|امي|أمي|mama|baba|mom|dad|grandma|grandpa|teta|gedo/iu;
/** The message already says when, in words the engine keeps as part of the title. */
const TIMEISH = /قبل|بعد|abl|ba3d|before|after|كل|kol|every|الشهر|الاسبوع|الأسبوع|month|week|shahr|esbo3|النهارده|انهارده|today|naharda|lama|لما|when|(?<![\p{L}\d])[0-9٠-٩]+(?![\p{L}\d])/iu;
/** The message already says how the money comes back. */
const RETURNS = /رجع|يرجع|ترجع|هرجع|هيرجع|هترجع|دفعتين|قسط|اقساط|أقساط|return|back|pay\s*day|rag3|yrga3|yerga3|hayrag3|harga3|2est|lama|لما/iu;
const VAGUE_MONEY = /(?:(?:شويه|شوية)\s+)?فلوس|(?:shwayet\s+)?felous|some money/iu;
const SHOPPING = /اشتري|أشتري|اجيب|أجيب|هات|buy|get|pick up|ashtery|ashtry|ageeb|agib|عيش|لبن|بيض|خضار|bread|milk|eggs|3esh|laban/iu;

function scriptKey(s: Script): keyof Clauses {
  return s === "english" ? "english" : s === "franco" ? "franco" : "arabic";
}

const items = (u: Understood) => u.create_items;
const hasTime = (u: Understood) => items(u).some((i) => i.due_at_local || i.remind_at_local);
const repeats = (u: Understood, text: string) => items(u).some((i) => i.repeat_every_minutes || i.repeat_rule) || (items(u).length > 0 && parseRepeat(text) !== null);
const debts = (u: Understood) => items(u).filter((i) => i.type === "debt");
const spends = (u: Understood) => u.app_actions.filter((a) => a.kind === "log_money");
const assigns = (u: Understood) => u.app_actions.filter((a) => a.kind === "assign_task");

/** What the user's own message already does well: those tips are known, never suggested again. */
export function skillsUsed(input: UnderstandInput): TipKind[] {
  const text = input.text.trim();
  if (!text || text.startsWith(FORWARD_MARK.trim())) return [];
  const u = understand(input);
  const out: TipKind[] = [];
  if (hasTime(u) && items(u).some((i) => i.type !== "debt")) out.push("time");
  if (repeats(u, text)) out.push("repeat");
  if (items(u).some((i) => i.place)) out.push("place");
  if (debts(u).some((d) => d.due_at_local)) out.push("payback");
  if (spends(u).some((a) => a.kind === "log_money" && a.section)) out.push("section");
  if (assigns(u).some((a) => a.kind === "assign_task" && a.due_at_local)) out.push("deadline");
  return out;
}

/** True when `after` does the thing a tip of this kind promises. */
function gained(kind: TipKind, after: Understood, text: string): boolean {
  switch (kind) {
    case "time":
      return hasTime(after);
    case "repeat":
      return repeats(after, text) && hasTime(after);
    case "place":
      return items(after).some((i) => i.place);
    case "payback":
      return debts(after).some((d) => d.due_at_local && d.debt?.amount);
    case "amount":
      return debts(after).some((d) => d.debt?.amount) || spends(after).length > 0;
    case "section":
      return spends(after).some((a) => a.kind === "log_money" && a.section);
    case "deadline":
      return assigns(after).some((a) => a.kind === "assign_task" && a.due_at_local);
  }
}

/** One stronger way to say this message, or null when there is nothing worth teaching. */
export function coachTip(input: CoachInput): Tip | null {
  const text = input.text.trim().replace(/[.!؟?]+$/u, "");
  if (!text || text.length > MAX_CHARS || input.text.trim().startsWith(FORWARD_MARK.trim())) return null;
  // A short answer to Zaki's own question ("5", "Khaled", "yes") is not where to teach.
  const last = input.history?.[input.history.length - 1];
  if (last?.role === "assistant" && /[?؟]\s*\S{0,3}\s*$/u.test(last.text) && text.split(/\s+/).length <= 4) return null;
  const u = understand({ ...input, text });
  if (u.crisis) return null;
  const s = scriptKey(u.script);
  const f = fold(text);
  const skip = new Set(input.skip ?? []);
  const tries: { kind: TipKind; clause: string }[] = [];
  const add = (kind: TipKind, clause: string) => {
    if (!skip.has(kind)) tries.push({ kind, clause });
  };

  if (u.ask === "time") {
    if (MONTHLY.test(f)) add("repeat", CLAUSE.monthly![s]);
    else if (DAILY.test(f)) add("repeat", CLAUSE.daily![s]);
    else if (WEEKLY.test(f)) add("repeat", CLAUSE.weekly![s]);
    if (SHOPPING.test(f)) add("place", CLAUSE.place![s]);
    add("time", CLAUSE.time![s]);
  } else if (u.ask === "amount") {
    const on = ON;
    if (u.askAbout && !/bill|الحساب/u.test(u.askAbout)) add("amount", `500 ${CLAUSE.byDay![s]}`);
    else {
      const first = (input.app?.sections ?? []).find((x) => (x.kind ?? "expense") === "expense" && !x.circle);
      add("amount", first ? `${CLAUSE.spend![s]} ${on[s]} ${first.name}` : CLAUSE.spend![s]);
    }
  } else if (!u.ask && !u.chat) {
    const plans = items(u).filter((i) => i.type === "reminder" || i.type === "task");
    const oneOff = plans.length > 0 && !repeats(u, text);
    if (oneOff && hasTime(u) && RECURS.test(f) && FAMILY.test(f) && !/بعد|ba3d|\bin\b|\bafter\b/iu.test(f)) add("repeat", CLAUSE.everyWeek![s]);
    if (plans.some((i) => i.type === "task" && !i.place && !i.due_at_local) && SHOPPING.test(f)) add("place", CLAUSE.place![s]);
    const open = debts(u).filter((d) => !d.due_at_local);
    if (open.length && !RETURNS.test(f)) add("payback", CLAUSE[open[0]!.debt?.direction === "i_owe" ? "iPay" : "paidToMe"]![s]);
    const sections = (input.app?.sections ?? []).filter((x) => (x.kind ?? "expense") === "expense" && !x.circle);
    if (spends(u).some((a) => a.kind === "log_money" && !a.section && a.money_kind === "expense") && sections[0] && !RETURNS.test(f) && !debts(u).length) add("section", `${ON[s]} ${sections[0].name}`);
    if (assigns(u).some((a) => a.kind === "assign_task" && !a.due_at_local) && !TIMEISH.test(f)) add("deadline", CLAUSE.deadline![s]);
  }

  for (const { kind, clause } of tries) {
    // "خالد خد مني فلوس" → "خالد خد مني 500 …": the amount goes where the vague words were.
    const better = kind === "amount" && /^500 /.test(clause) && VAGUE_MONEY.test(text) ? `${text.replace(VAGUE_MONEY, "500")} ${clause.slice(4)}` : `${text} ${clause}`;
    const after = understand({ ...input, text: better });
    if (after.ask || after.crisis || after.chat) continue;
    if (!gained(kind, after, better)) continue;
    return { kind, better };
  }
  return null;
}
