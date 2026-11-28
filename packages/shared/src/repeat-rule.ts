import { z } from "zod";
import { fold } from "./understand/text";

/**
 * Repeat rules (2026-11-28, "every feature fully flexible"): one shape for everything that comes
 * back, read from what the user says. "Every N minutes" (repeat.ts) stays for plain intervals;
 * a rule covers chosen weekdays, a day of the month, the nth weekday, yearly dates, skipped
 * weekdays, an end date and a number of times. Pure: the server's tick and the phone's local
 * notifications compute the same occurrences from the same rule, in the user's time zone.
 */

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const RepeatFreq = z.enum(["hour", "day", "week", "month", "year"]);
export type RepeatFreq = z.infer<typeof RepeatFreq>;

export const RepeatRule = z.object({
  freq: RepeatFreq,
  /** Every N hours / days / weeks / months / years. */
  every: z.number().int().min(1).max(99).default(1),
  /** Weekdays, 0 = Sunday. week: the days it falls on (empty = the start's weekday); day: only these days. */
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  /** month / year: the day of the month (1-31; -1 = the last day). Null = the start's day. */
  month_day: z.number().int().min(-1).max(31).nullable().default(null),
  /** month: the nth weekday ("first Friday": nth 1 with days [5]; -1 = the last one). */
  nth: z.number().int().min(-1).max(5).nullable().default(null),
  /** year: the month (1-12). Null = the start's month. */
  month: z.number().int().min(1).max(12).nullable().default(null),
  /** Local times on each day it falls on (hour: the first is the anchor). */
  times: z.array(HHMM).min(1).max(6),
  /** The first local day counted. */
  start: Day,
  /** The last local day it may fall on. */
  until: Day.nullable().default(null),
  /** How many times in all. */
  count: z.number().int().min(1).max(1000).nullable().default(null),
  /** Weekdays it never falls on ("except Friday"). */
  skip: z.array(z.number().int().min(0).max(6)).max(6).default([]),
});
export type RepeatRule = z.infer<typeof RepeatRule>;

/** Money that comes with a reminder: a recurring bill (Done logs it) or a debt's instalment (Done pays it). */
export const ItemMoney = z.object({
  kind: z.enum(["bill", "instalment"]),
  amount: z.number().positive().max(100_000_000),
  /** instalment: the other person and which way the debt goes. */
  person: z.string().trim().min(1).max(60).nullable().default(null),
  direction: z.enum(["owed_to_me", "i_owe"]).nullable().default(null),
  /** bill: the Daftar section it is logged in when paid (a name the server resolves). */
  section: z.string().trim().min(1).max(60).nullable().default(null),
});
export type ItemMoney = z.infer<typeof ItemMoney>;

/** Parses stored money on an item; anything that doesn't fit is none. */
export function readMoney(value: unknown): ItemMoney | null {
  const r = ItemMoney.safeParse(value);
  return r.success ? r.data : null;
}

/** Parses a stored rule; anything that doesn't fit is no rule (old rows, a hand-edited JSON). */
export function readRule(value: unknown): RepeatRule | null {
  const r = RepeatRule.safeParse(value);
  return r.success ? r.data : null;
}

// ---------- dates without a time zone library ----------

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS;
const fromNum = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const shiftDay = (d: string, days: number) => fromNum(dayNum(d) + days);
const weekday = (d: string) => new Date(dayNum(d) * DAY_MS).getUTCDay();
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(date: Date, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    fmtCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

/** The local day and "HH:MM" of an instant. */
export function localOf(date: Date, tz: string): { day: string; time: string } {
  try {
    return parts(date, tz);
  } catch {
    return parts(date, "UTC");
  }
}

/** A local wall-clock time in `tz` as an instant (two passes over the zone's offset). */
export function zonedInstant(day: string, time: string, tz: string): Date {
  const guess = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5));
  let at = guess;
  for (let i = 0; i < 2; i++) {
    const p = localOf(new Date(at), tz);
    const seen = Date.UTC(+p.day.slice(0, 4), +p.day.slice(5, 7) - 1, +p.day.slice(8, 10), +p.time.slice(0, 2), +p.time.slice(3, 5));
    at += guess - seen;
  }
  return new Date(at);
}

// ---------- occurrences ----------

/** Does the rule fall on this local day (count aside)? */
export function fallsOn(rule: RepeatRule, d: string): boolean {
  const n = dayNum(d);
  const s = dayNum(rule.start);
  if (n < s) return false;
  if (rule.until && n > dayNum(rule.until)) return false;
  const wd = weekday(d);
  if (rule.skip.includes(wd)) return false;
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7);
  const md = +d.slice(8, 10);
  const sy = +rule.start.slice(0, 4);
  const sm = +rule.start.slice(5, 7);
  const sd = +rule.start.slice(8, 10);
  const dim = daysInMonth(y, m);
  const onDay = (want: number) => md === (want === -1 ? dim : Math.min(want, dim));
  switch (rule.freq) {
    case "hour":
    case "day":
      return (n - s) % rule.every === 0 && (!rule.days.length || rule.days.includes(wd));
    case "week": {
      const days = rule.days.length ? rule.days : [weekday(rule.start)];
      const weekStart = s - weekday(rule.start);
      return Math.floor((n - weekStart) / 7) % rule.every === 0 && days.includes(wd);
    }
    case "month": {
      if ((y * 12 + m - (sy * 12 + sm)) % rule.every !== 0) return false;
      if (rule.nth != null) {
        const want = rule.days.length ? rule.days : [weekday(rule.start)];
        if (!want.includes(wd)) return false;
        return rule.nth === -1 ? md + 7 > dim : Math.ceil(md / 7) === rule.nth;
      }
      return onDay(rule.month_day ?? sd);
    }
    case "year":
      return (y - sy) % rule.every === 0 && m === (rule.month ?? sm) && onDay(rule.month_day ?? sd);
  }
}

/** Longest stretch scanned for one call (ten years of days). */
const MAX_SCAN_DAYS = 3660;

/**
 * Occurrences strictly after `after`, soonest first, at most `max`. `awake` filters only
 * "every N hours" rules (a chosen clock time is kept even at night: the user picked it).
 */
export function ruleOccurrences(rule: RepeatRule, tz: string, after: Date, max: number, awake: (at: Date) => boolean = () => true): Date[] {
  const out: Date[] = [];
  if (max <= 0) return out;
  const times = [...rule.times].sort();
  if (rule.freq === "hour") {
    const anchor = zonedInstant(rule.start, times[0]!, tz).getTime();
    const step = rule.every * 3600_000;
    let k = 0;
    if (rule.count == null) k = Math.max(0, Math.floor((after.getTime() - anchor) / step));
    let counted = 0;
    for (let scanned = 0; out.length < max && scanned < 24 * 400; scanned++, k++) {
      const at = new Date(anchor + k * step);
      const day = localOf(at, tz).day;
      if (rule.until && dayNum(day) > dayNum(rule.until)) break;
      if (rule.skip.includes(weekday(day)) || (rule.days.length && !rule.days.includes(weekday(day)))) continue;
      counted++;
      if (rule.count != null && counted > rule.count) break;
      if (at > after && awake(at)) out.push(at);
    }
    return out;
  }
  // With a count every occurrence from the start is counted; without one, start near `after`.
  const afterDay = localOf(after, tz).day;
  let d = rule.count == null ? (dayNum(afterDay) - 1 > dayNum(rule.start) ? shiftDay(afterDay, -1) : rule.start) : rule.start;
  let counted = 0;
  for (let scanned = 0; out.length < max && scanned < MAX_SCAN_DAYS + (rule.count == null ? 0 : dayNum(afterDay) - dayNum(rule.start)); scanned++, d = shiftDay(d, 1)) {
    if (rule.until && dayNum(d) > dayNum(rule.until)) break;
    if (!fallsOn(rule, d)) continue;
    for (const t of times) {
      counted++;
      if (rule.count != null && counted > rule.count) return out;
      const at = zonedInstant(d, t, tz);
      if (at > after) {
        out.push(at);
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

/** Is the item repeating, either way? */
export const isRepeating = (i: { repeat_every_minutes?: number | null; repeat_rule?: unknown }) => Boolean(i.repeat_every_minutes || i.repeat_rule);

// ---------- reading a rule from a message ----------

/** What a message says about repeating, before it is tied to a first time. */
export interface RepeatSpec {
  freq: RepeatFreq;
  every: number;
  days: number[];
  month_day: number | null;
  nth: number | null;
  month: number | null;
  /** "until the end of the month" (a local day) or a span counted from the first time. */
  until: string | null;
  for_days: number | null;
  count: number | null;
  skip: number[];
  /** Two or more clock times named for each day ("8 الصبح و 8 بالليل"), "HH:MM". */
  times: string[];
}

const WD_WORDS: [RegExp, number][] = [
  [/^(?:ال)?(?:احد|حد)$|^(?:el)?(?:7ad|had|a7ad|ahad)$|^sun(?:day)?s?$/, 0],
  [/^(?:ال)?(?:اتنين|اثنين|تنين)$|^(?:el)?(?:etnen|itnen|etneen|tneen)$|^mon(?:day)?s?$/, 1],
  [/^(?:ال)?(?:تلات|ثلاث|تلاتا|ثلاثا|تلاته|ثلاثه|ثلاثاء|تلاتاء)$|^(?:el)?(?:talat|tala2|talata|solasa)$|^tue(?:s|sday)?s?$/, 2],
  [/^(?:ال)?(?:اربع|اربعا|اربعاء)$|^(?:el)?(?:arba3|arbe3|arb3a|arba3a)$|^wed(?:nesday)?s?$/, 3],
  [/^(?:ال)?(?:خميس)$|^(?:el)?(?:5amis|khamis|5ames|khamees)$|^thu(?:rs|rsday)?s?$/, 4],
  [/^(?:ال)?(?:جمعه|جمعا)$|^(?:el)?(?:gom3a|gum3a|gem3a|gom3ah)$|^fri(?:day)?s?$/, 5],
  [/^(?:ال)?(?:سبت)$|^(?:el)?(?:sabt)$|^sat(?:urday)?s?$/, 6],
];
const weekdayWord = (w: string): number | null => {
  const t = w.replace(/^(?:يوم|و|وال|بال|لل)(?=..)/, "").replace(/^(?:w|we|wel|w-el)(?=(?:el)?[a-z0-9])/, "");
  for (const [re, n] of WD_WORDS) if (re.test(t) || re.test(w)) return n;
  return null;
};

const MONTHS: [RegExp, number][] = [
  [/^(?:يناير|jan(?:uary)?|yanayer)$/, 1],
  [/^(?:فبراير|feb(?:ruary)?|febrayer)$/, 2],
  [/^(?:مارس|mar(?:ch)?|mares)$/, 3],
  [/^(?:ابريل|apr(?:il)?|abril)$/, 4],
  [/^(?:مايو|may|mayo)$/, 5],
  [/^(?:يونيو|jun(?:e)?|yonyo)$/, 6],
  [/^(?:يوليو|jul(?:y)?|yolyo)$/, 7],
  [/^(?:اغسطس|aug(?:ust)?|aghostos)$/, 8],
  [/^(?:سبتمبر|sep(?:t|tember)?)$/, 9],
  [/^(?:اكتوبر|oct(?:ober)?)$/, 10],
  [/^(?:نوفمبر|nov(?:ember)?)$/, 11],
  [/^(?:ديسمبر|dec(?:ember)?)$/, 12],
];
const monthWord = (w: string) => MONTHS.find(([re]) => re.test(w.replace(/^ل(?=..)/, "")))?.[1] ?? null;

const NUM_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
  اتنين: 2, تلات: 3, تلاته: 3, ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, تمن: 8, تمانيه: 8, تسع: 9, تسعه: 9, عشر: 10, عشره: 10,
  tlt: 3, talat: 3, arba3: 4, "5ams": 5, sett: 6, sab3: 7, taman: 8, tes3: 9, "3ashr": 10, "3ashara": 10,
};
const numOf = (w: string | undefined): number | null => {
  if (!w) return null;
  if (/^\d{1,3}$/.test(w)) return +w;
  return NUM_WORDS[w] ?? null;
};
const ORDINALS: Record<string, number> = {
  first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, last: -1,
  اول: 1, تاني: 2, ثاني: 2, تالت: 3, ثالث: 3, رابع: 4, اخر: -1, awel: 1, tany: 2, talet: 3, rabe3: 4, a5er: -1, akher: -1,
};

const REPEAT_WORD = /(?:^|\s)(?:كل|kol|koll|kul|every|each)\s|(?:^|\s)(?:daily|weekly|monthly|yearly|annually|weekdays|يوميا|اسبوعيا|شهريا|سنويا)(?:\s|$)|ايام الشغل|ايام الاسبوع|ayam el sho8l|ayam el shoghl|work ?days?/;

const WEEKEND_FREE: number[] = [0, 1, 2, 3, 4];

/**
 * Reads a repeat from a message, or null. Conservative: it needs a repeat word ("كل", "every",
 * "weekly", "أيام الشغل"), and "every hour" style intervals with nothing else are left to the
 * minutes path (repeat_every_minutes). `workdays` = the country's working days (Egypt Sun–Thu).
 */
export function parseRepeat(text: string, workdays: number[] = WEEKEND_FREE): RepeatSpec | null {
  const f = ` ${fold(text).replace(/[،,.!?؟:;()\-–]+/g, " ").replace(/\s+/g, " ").trim()} `;
  if (!REPEAT_WORD.test(f)) return null;
  const words = f.trim().split(" ");
  const spec: RepeatSpec = { freq: "day", every: 1, days: [], month_day: null, nth: null, month: null, until: null, for_days: null, count: null, skip: [], times: [] };
  let found = false;

  // Skipped days first, so "every day except Friday" doesn't read Friday as the day.
  let rest = f;
  const sk = f.match(/(?:^|\s)(ما عدا|ماعدا|عدا|غير|الا|ma3ada|ma 3ada|3ada|except|but not|not on|excluding)\s+(.*)$/);
  if (sk) {
    const taken: string[] = [];
    for (const w of sk[2]!.split(" ")) {
      if (/^(?:يوم|و|and|w|we|wel|el|ال|on|or|او)$/.test(w)) {
        taken.push(w);
        continue;
      }
      const n = weekdayWord(w);
      if (n == null) break;
      taken.push(w);
      if (!spec.skip.includes(n)) spec.skip.push(n);
    }
    if (spec.skip.length) rest = f.replace(`${sk[1]} ${taken.join(" ")}`, " ");
  }

  // Working days.
  if (/ايام الشغل|ايام الاسبوع|ayam el sho8l|ayam el shoghl|weekdays?|work ?days?|working days/.test(rest)) {
    spec.freq = "week";
    spec.days = [...workdays];
    found = true;
  }

  // "every N hours" with a span or day limits → an hourly rule; alone it stays an interval.
  const hours = rest.match(/(?:كل|kol|koll|every)\s+(?:(\d{1,2}|[^\s]+)\s+)?(ساعه|ساعات|ساعتين|sa3a|sa3at|sa3teen|hours?|hrs?)(?:\s|$)/);
  if (hours) {
    const n = /ساعتين|sa3teen/.test(hours[2]!) ? 2 : (numOf(hours[1]) ?? 1);
    spec.freq = "hour";
    spec.every = Math.min(24, Math.max(1, n));
    found = true;
  }

  // Every N days / weeks / months / years ("كل يومين", "كل 3 أيام", "every other week").
  const UNIT_RE = "(يوم|ايام|يومين|اسبوع|اسابيع|اسبوعين|جمعه|شهر|شهور|اشهر|شهرين|سنه|سنين|سنتين|عام|yom|youm|ayam|yomen|yomein|esbo3|asabe3|esbo3en|shahr|shohor|shahren|sana|sanaten|sneen|days?|weeks?|months?|years?)(?:\\s|$)";
  const direct = rest.match(new RegExp(`(?:كل|kol|koll|kul|every|each)\\s+()${UNIT_RE}`));
  const unit = direct ?? rest.match(
    /(?:كل|kol|koll|kul|every|each)\s+(?:(other|\d{1,2}|[^\s]+)\s+)?(يوم|ايام|يومين|اسبوع|اسابيع|اسبوعين|جمعه|شهر|شهور|اشهر|شهرين|سنه|سنين|سنتين|عام|yom|youm|ayam|yomen|yomein|esbo3|asabe3|esbo3en|shahr|shohor|shahren|sana|sanaten|sneen|days?|weeks?|months?|years?)(?:\s|$)/,
  );
  if (unit && spec.freq !== "hour") {
    const u = unit[2]!;
    const dual = /يومين|اسبوعين|شهرين|سنتين|yomen|yomein|esbo3en|shahren|sanaten/.test(u);
    const n = dual ? 2 : unit[1] === "other" ? 2 : (numOf(unit[1]) ?? (unit[1] && !/^(other)$/.test(unit[1]) && weekdayWord(unit[1]) == null ? null : 1));
    const freq: RepeatFreq = /يوم|ايام|yom|youm|ayam|day/.test(u) ? "day" : /اسبوع|اسابيع|جمعه|esbo3|asabe3|week/.test(u) ? "week" : /شهر|شهور|اشهر|shahr|shohor|month/.test(u) ? "month" : "year";
    // "كل يوم جمعه" names a weekday: handled below as a weekly rule.
    if (n != null) {
      if (spec.freq !== "week" || freq !== "day") {
        spec.freq = freq;
        spec.every = Math.max(1, Math.min(99, n));
      }
      found = true;
    }
  }
  if (/(?:^|\s)(?:daily|يوميا)(?:\s|$)/.test(rest) && !found) (spec.freq = "day"), (found = true);
  if (/(?:^|\s)(?:weekly|اسبوعيا)(?:\s|$)/.test(rest)) (spec.freq = "week"), (found = true);
  if (/(?:^|\s)(?:monthly|شهريا)(?:\s|$)/.test(rest)) (spec.freq = "month"), (found = true);
  if (/(?:^|\s)(?:yearly|annually|سنويا)(?:\s|$)/.test(rest)) (spec.freq = "year"), (found = true);

  // Weekdays named after the repeat word ("كل حد وتلات", "every Monday and Thursday").
  const after = rest.match(/(?:كل|kol|koll|kul|every|each)\s+(.*)$/);
  if (after && spec.freq !== "month" && spec.freq !== "year") {
    const days: number[] = [];
    for (const w of after[1]!.split(" ").slice(0, 8)) {
      if (/^(?:يوم|and|w|we|و|el|ال|on|da|ده|&|\+|يومي)$/.test(w)) continue;
      const n = weekdayWord(w);
      if (n == null) {
        if (days.length) break;
        continue;
      }
      if (!days.includes(n)) days.push(n);
    }
    if (days.length) {
      if (spec.freq === "hour" || (spec.freq === "day" && spec.every > 1)) spec.days = days;
      else {
        if (spec.freq !== "week") spec.every = 1;
        spec.freq = "week";
        spec.days = days.sort((a, b) => a - b);
      }
      found = true;
    }
  }

  // "on fridays ... every week": a weekly rule with its day named elsewhere in the message.
  if (spec.freq === "week" && !spec.days.length) {
    const named = rest.trim().split(" ").map(weekdayWord).filter((n): n is number => n != null);
    if (named.length) spec.days = [...new Set(named)].sort((a, b) => a - b);
  }

  // The nth weekday of the month ("أول جمعه في الشهر", "last Thursday of every month").
  const nth = rest.match(/(?:^|\s)(first|1st|second|2nd|third|3rd|fourth|4th|last|اول|تاني|ثاني|تالت|ثالث|رابع|اخر|awel|tany|talet|rabe3|a5er|akher)\s+(?:يوم\s+)?([^\s]+)\s+(?:في|من|of|f|fel|men|in)\s+(?:كل\s+|the\s+|every\s+|el\s?|ال)?(?:شهر|month|shahr)/);
  if (nth) {
    const wd = weekdayWord(nth[2]!);
    if (wd != null) {
      spec.freq = "month";
      spec.every = spec.every || 1;
      spec.nth = ORDINALS[nth[1]!] ?? 1;
      spec.days = [wd];
      found = true;
    } else if (/^(?:يوم|day|yom)$/.test(nth[2]!) && (ORDINALS[nth[1]!] ?? 1) === -1) {
      spec.freq = "month";
      spec.month_day = -1;
      found = true;
    }
  }
  if (/(?:اخر يوم في|اخر يوم من|اخر الشهر كل شهر|last day of)(?: كل| the| every)? (?:شهر|الشهر|month)|a5er yom fel shahr|end of (?:the|every) month/.test(rest)) {
    spec.freq = "month";
    spec.month_day = -1;
    found = true;
  }

  // A day of the month ("يوم 1 كل شهر", "on the 15th of every month", "كل شهر يوم 5").
  const md =
    rest.match(/(?:يوم|yom|youm|on the|the|on)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(?:في|من|of|f|fel|men)?\s*(?:كل\s+|every\s+|each\s+|the\s+|ال)?(?:شهر|month|shahr))/) ??
    rest.match(/(?:كل|every|each|kol)\s+(?:شهر|month|shahr)\s+(?:يوم|yom|youm|on the|on|the)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s|$)/) ??
    rest.match(/(?:^|\s)(\d{1,2})(?:st|nd|rd|th)?\s+(?:من|في|of|f|fel|men)?\s*(?:كل|every|each|kol)\s+(?:شهر|month|shahr)/);
  if (md && +md[1]! >= 1 && +md[1]! <= 31) {
    spec.freq = spec.freq === "year" ? "year" : "month";
    spec.month_day = +md[1]!;
    spec.nth = null;
    found = true;
  }

  // A yearly date ("كل سنه يوم 5 مارس", "every year on March 5", "every 12/3").
  if (spec.freq === "year" || /(?:كل سنه|every year|kol sana|yearly|سنويا|annually)/.test(rest)) {
    const m1 = rest.match(/(\d{1,2})\s+([^\s]+)/);
    const m2 = rest.match(/([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?/);
    let mo: number | null = null;
    let dd: number | null = null;
    if (m1 && monthWord(m1[2]!) != null) (mo = monthWord(m1[2]!)), (dd = +m1[1]!);
    else if (m2 && monthWord(m2[1]!) != null) (mo = monthWord(m2[1]!)), (dd = +m2[2]!);
    const slash = rest.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\s|$)/);
    if (mo == null && slash) (dd = +slash[1]!), (mo = +slash[2]!);
    if (mo && dd && dd <= 31 && mo <= 12) {
      spec.freq = "year";
      spec.month = mo;
      spec.month_day = dd;
      found = true;
    } else if (!found && /(?:كل سنه|every year|kol sana)/.test(rest)) {
      spec.freq = "year";
      found = true;
    }
  }

  if (!found) return null;

  // How long: "لمده 10 ايام", "for 2 weeks", "10 مرات", "until the end of the month".
  const span = rest.match(/(?:^|\s)(?:لمده|مده|for|lemodet|le modet|l modet)\s+(\d{1,3}|a|an|one|واحد|two|three|four|five|six|seven|ten|اتنين|تلات|تلاته|ثلاث|اربع|خمس|ست|سبع|عشر|عشره)?\s*(يوم|ايام|يومين|اسبوع|اسابيع|اسبوعين|شهر|شهور|شهرين|yom|ayam|esbo3|asabe3|shahr|shohor|days?|weeks?|months?)(?:\s|$)/);
  if (span) {
    const u = span[2]!;
    const dual = /يومين|اسبوعين|شهرين/.test(u);
    const n = dual ? 2 : (numOf(span[1]) ?? 1);
    spec.for_days = /يوم|ايام|yom|ayam|day/.test(u) ? n : /اسبوع|اسابيع|esbo3|asabe3|week/.test(u) ? n * 7 : n * 30;
  }
  const times = rest.match(/(?:^|\s)(\d{1,3}|[^\s]+)\s+(?:مرات|مره|marat|times)(?:\s|$)/);
  if (times && !/(?:في|fel|a|per)\s+(?:اليوم|يوم|day)/.test(rest.slice(rest.indexOf(times[0]!)))) spec.count = numOf(times[1]) ?? null;
  const until = rest.match(/(?:^|\s)(?:لحد|لغايه|حتي|until|till|lehad|le7ad|l7ad|leghayet)\s+(.{1,40})/) ?? rest.match(/(?:^|\s)(لاخر\s.{1,30})/);
  if (until) spec.until = untilWords(until[1]!.trim().replace(/^لاخر/, "اخر"));
  // "monthly on the 20th", "كل شهر ... يوم 20": a day of the month said apart from the repeat words.
  if (spec.freq === "month" && spec.month_day == null && spec.nth == null) {
    const day = rest.match(/(?:^|\s)(?:يوم|yom|youm|on the|the)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s|$)/);
    if (day && +day[1]! >= 1 && +day[1]! <= 31) spec.month_day = +day[1]!;
  }
  return spec;
}

/** "اخر الشهر" / "end of the month" → "end-of-month"; a date → "MM-DD" or "YYYY-MM-DD" kept as words to resolve later. */
function untilWords(w: string): string | null {
  if (/^(?:اخر الشهر|الشهر|نهايه الشهر|end of (?:the )?month|the end of the month|a5er el shahr)/.test(w)) return "end-of-month";
  if (/^(?:اخر السنه|السنه|نهايه السنه|end of (?:the )?year|a5er el sana)/.test(w)) return "end-of-year";
  const slash = w.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (slash) return `${slash[3] ? (slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : "*"}-${pad(+slash[2]!)}-${pad(+slash[1]!)}`;
  const a = w.match(/^(\d{1,2})\s+([^\s]+)/);
  if (a && monthWord(a[2]!)) return `*-${pad(monthWord(a[2]!)!)}-${pad(+a[1]!)}`;
  const b = w.match(/^([a-z]+)\s+(\d{1,2})/);
  if (b && monthWord(b[1]!)) return `*-${pad(monthWord(b[1]!)!)}-${pad(+b[2]!)}`;
  return null;
}

/**
 * A full rule from what the message said and the first time ("YYYY-MM-DDTHH:mm" local).
 * `today` is the user's local day; an end date without a year is the next one on or after the start.
 */
export function ruleFrom(spec: RepeatSpec, first: string, today: string): RepeatRule {
  const start = first.slice(0, 10) < today ? today : first.slice(0, 10);
  const time = first.slice(11, 16) || "09:00";
  let until: string | null = null;
  // "for 5 days" / "for a month" counts from today, whatever day the first one falls on.
  if (spec.for_days) until = shiftDay(today, spec.for_days - 1);
  else if (spec.until === "end-of-month") {
    const y = +start.slice(0, 4);
    const m = +start.slice(5, 7);
    until = `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`;
  } else if (spec.until === "end-of-year") until = `${start.slice(0, 4)}-12-31`;
  else if (spec.until?.startsWith("*-")) {
    const md = spec.until.slice(2);
    until = `${start.slice(0, 4)}-${md}` >= start ? `${start.slice(0, 4)}-${md}` : `${+start.slice(0, 4) + 1}-${md}`;
  } else if (spec.until) until = spec.until;
  const times = spec.times.length ? [...new Set(spec.times)].sort() : [time];
  return RepeatRule.parse({
    freq: spec.freq,
    every: spec.every,
    days: spec.days,
    month_day: spec.month_day,
    nth: spec.nth,
    month: spec.month,
    times,
    start,
    until,
    count: spec.count,
    skip: spec.skip,
  });
}

/** True when the spec says nothing a plain "every N minutes" can't (an hourly or daily interval alone). */
export function isPlainInterval(spec: RepeatSpec): boolean {
  const extra = spec.days.length || spec.skip.length || spec.until || spec.for_days || spec.count || spec.times.length > 1;
  return !extra && (spec.freq === "hour" || (spec.freq === "day" && spec.every === 1));
}

// ---------- words for a rule ----------

const WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WD_AR = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const MO_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MO_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function clock(t: string, lang: "ar" | "en"): string {
  const h = +t.slice(0, 2);
  const m = t.slice(3, 5);
  const h12 = h % 12 || 12;
  return lang === "en" ? `${h12}:${m} ${h < 12 ? "AM" : "PM"}` : `${h12}:${m} ${h < 12 ? "ص" : "م"}`;
}
const shortDate = (d: string, lang: "ar" | "en") => (lang === "en" ? `${+d.slice(8, 10)} ${MO_EN[+d.slice(5, 7) - 1]}` : `${+d.slice(8, 10)} ${MO_AR[+d.slice(5, 7) - 1]}`);

/** One short line: "Sun and Tue, 8:00 PM, until 31 Dec". Latin digits in Arabic too. */
export function describeRule(rule: RepeatRule, lang: "ar" | "en"): string {
  const and = lang === "en" ? " and " : " و";
  const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(lang === "en" ? ", " : "، ")}${and}${xs[xs.length - 1]}`);
  const wd = (ns: number[]) => list([...ns].sort((a, b) => a - b).map((n) => (lang === "en" ? WD_EN : WD_AR)[n]!));
  const n = rule.every;
  const E = lang === "en";
  let head: string;
  const workdays = rule.days.length === 5 && [0, 1, 2, 3, 4].every((d) => rule.days.includes(d));
  switch (rule.freq) {
    case "hour":
      head = E ? (n === 1 ? "Every hour" : `Every ${n} hours`) : n === 1 ? "كل ساعة" : n === 2 ? "كل ساعتين" : `كل ${n} ساعات`;
      break;
    case "day":
      head = E ? (n === 1 ? "Every day" : `Every ${n} days`) : n === 1 ? "كل يوم" : n === 2 ? "كل يومين" : `كل ${n} أيام`;
      break;
    case "week": {
      const days = rule.days.length ? rule.days : [weekday(rule.start)];
      const names = workdays ? (E ? "workdays" : "أيام الشغل") : wd(days);
      head = E ? (n === 1 ? `Every ${names}` : `Every ${n === 2 ? "other" : n} weeks, ${names}`) : n === 1 ? `كل ${names}` : `${n === 2 ? "كل أسبوعين" : `كل ${n} أسابيع`}، ${names}`;
      break;
    }
    case "month": {
      const every = E ? (n === 1 ? "every month" : `every ${n} months`) : n === 1 ? "كل شهر" : n === 2 ? "كل شهرين" : `كل ${n} شهور`;
      if (rule.nth != null) {
        const ord = E ? { 1: "First", 2: "Second", 3: "Third", 4: "Fourth", 5: "Fifth", [-1]: "Last" }[rule.nth] : { 1: "أول", 2: "تاني", 3: "تالت", 4: "رابع", 5: "خامس", [-1]: "آخر" }[rule.nth];
        const day = wd(rule.days.length ? rule.days : [weekday(rule.start)]);
        head = E ? `${ord} ${day} of ${every}` : `${ord} ${day} ${every}`;
      } else {
        const d = rule.month_day ?? +rule.start.slice(8, 10);
        head = d === -1 ? (E ? `Last day of ${every}` : `آخر يوم ${every}`) : E ? `${every[0]!.toUpperCase()}${every.slice(1)} on the ${d}${["th", "st", "nd", "rd"][d % 10 > 3 || Math.floor(d / 10) === 1 ? 0 : d % 10]}` : `${every} يوم ${d}`;
      }
      break;
    }
    case "year": {
      const mo = rule.month ?? +rule.start.slice(5, 7);
      const d = rule.month_day ?? +rule.start.slice(8, 10);
      const date = E ? `${d === -1 ? "last day of" : d} ${MO_EN[mo - 1]}` : `${d === -1 ? "آخر يوم في" : d} ${MO_AR[mo - 1]}`;
      head = E ? (n === 1 ? `Every year on ${date}` : `Every ${n} years on ${date}`) : n === 1 ? `كل سنة يوم ${date}` : `كل ${n} سنين يوم ${date}`;
      break;
    }
  }
  const bits = [head];
  if (rule.freq === "day" && rule.days.length) bits.push(wd(rule.days));
  if (rule.freq === "hour" && rule.days.length) bits.push(wd(rule.days));
  if (rule.freq !== "hour") bits.push(list(rule.times.map((t) => clock(t, lang))));
  if (rule.skip.length) bits.push(E ? `except ${wd(rule.skip)}` : `ما عدا ${wd(rule.skip)}`);
  if (rule.until) bits.push(E ? `until ${shortDate(rule.until, lang)}` : `لحد ${shortDate(rule.until, lang)}`);
  if (rule.count) bits.push(E ? `${rule.count} times` : `${rule.count} مرات`);
  return bits.join(E ? ", " : "، ");
}
