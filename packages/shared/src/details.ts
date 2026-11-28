import { z } from "zod";
import { fold } from "./understand/text";

/**
 * Details on any plan (step 2 of "every feature fully flexible", 2026-11-28): a booking code, a
 * phone number, an address, a link, a size, or any "label: value" the user writes. Read by code
 * from the message, never by the model (the model's output schema has no room to spare). Pure.
 */
export const ItemDetail = z.object({
  key: z.string().trim().min(1).max(30),
  value: z.string().trim().min(1).max(200),
});
export type ItemDetail = z.infer<typeof ItemDetail>;
export const MAX_DETAILS = 8;
export const ItemDetails = z.array(ItemDetail).max(MAX_DETAILS);

/** Stored or sent details, kept only where they fit. */
export function readDetails(json: unknown): ItemDetail[] | null {
  if (!Array.isArray(json)) return null;
  const out = json.flatMap((d) => {
    const p = ItemDetail.safeParse(d);
    return p.success ? [p.data] : [];
  });
  return out.length ? out.slice(0, MAX_DETAILS) : null;
}

/** Old details first, new ones replace a detail with the same key. */
export function mergeDetails(old: ItemDetail[] | null | undefined, add: ItemDetail[]): ItemDetail[] {
  const out = [...(old ?? [])];
  for (const d of add) {
    const at = out.findIndex((o) => o.key === d.key && d.key !== "note");
    if (at >= 0) out[at] = d;
    else out.push(d);
  }
  return out.slice(-MAX_DETAILS);
}

// Known labels → one key each, so the app can show an icon and act (call, open, copy).
const LABELS: [string, RegExp][] = [
  ["code", /^(?:(?:ال)?رقم (?:ال)?(?:حجز|طلب|تاكيد|جلوس|حساب|فاتوره|اوردر|تذكره)|(?:ال)?كود|el code|code|booking(?: ref(?:erence)?| number| code)?|ref(?:erence)?(?: number)?|ticket(?: number| no)?|tracking(?: number)?|order(?: number| no)?|account(?: number| no)?|student id|id number|confirmation(?: number| code)?|(?:el )?raqam el 7agz)$/],
  ["phone", /^(?:رقمه|رقمها|رقمهم|(?:ال)?رقم (?:ال)?(?:تليفون|موبايل|عياده|محل)|(?:ال)?تليفون(?:ه|ها)?|(?:ال)?موبايل(?:ه|ها)?|phone(?: number)?|mobile|tel|(?:his|her|their) (?:number|phone)(?: is)?|number|rakamo|rakamha|ra2amo|ra2amha|nemrato)$/],
  ["address", /^(?:(?:ال)?عنوان(?:ه|ها)?|(?:ال)?مكان|address|location|(?:el )?3enwan)$/],
  ["place", /^(?:(?:ال)?ملعب|(?:ال)?نادي|(?:ال)?فرع|(?:ال)?استوديو|studio|venue|branch|gym|(?:el )?mal3ab|(?:el )?nady)$/],
  ["link", /^(?:(?:ال)?لينك|(?:ال)?رابط|link|url|(?:\S+ )?link)$/],
  ["size", /^(?:(?:ال)?مقاس(?:ه|ها|هم)?|size|(?:el )?ma2as)$/],
  ["note", /^(?:(?:ال)?ملاحظ(?:ه|ات)|note|notes|(?:el )?molaz?a)$/],
];
const keyOf = (label: string): string | null => {
  const f = fold(label).toLowerCase().replace(/\s+/g, " ").trim();
  for (const [key, re] of LABELS) if (re.test(f)) return key;
  return null;
};

const URL = /https?:\/\/[^\s،,]+/gi;
const PHONE = /(?<!\d)(?:\+?20)?0(?:1[0125]\d{8}|[2-9]\d{7,8})(?!\d)/;
/** Words that carry a time or a date: a segment with one is the plan, not a detail. */
const WHEN = /\d{1,2}(?::\d\d)?\s*(?:am|pm|ص|م)\b|(?:^|\s)(?:الساعه|بكره|بكرة|النهارده|tomorrow|today|tonight|sa3a|bokra|el sa3a)(?:\s|$)/i;
/** A label without a colon: only the known ones ("رقمه 0101…", "ticket number 318", "size 36"). */
const BARE = /^((?:(?:ال)?رقم (?:ال)?\S+)|رقمه|رقمها|(?:ال)?تليفون(?:ه|ها)?|(?:ال)?كود|el code|(?:his|her) number is|(?:his|her) phone|ticket number|booking ref|tracking|account number|(?:ال)?مقاس(?:ه|ها)?|size|rakamo|rakamha|(?:el )?3enwan|(?:ال)?عنوان|(?:ال)?لينك|link|note|ملاحظه|ملاحظة|(?:\S+ )?link)\s+(.+)$/i;

export interface FoundDetails {
  details: ItemDetail[];
  /** The message with the details taken out (for the plan's title). */
  rest: string;
}

/**
 * The details in one message. The first part (before the first "،", "," or ". ") is the plan
 * itself, so a label there doesn't count, unless `all` (adding to a plan already there).
 */
export function findDetails(text: string, opts: { all?: boolean } = {}): FoundDetails {
  const details: ItemDetail[] = [];
  let body = text;
  for (const m of text.match(URL) ?? []) {
    // A link with its own label ("link: …", "hotel link …") is read below; a bare one here.
    body = body.replace(m, " \u0001 ");
    details.push({ key: "link", value: m.replace(/[).]+$/, "") });
  }
  const parts = body.split(/\s*[،\n]\s*|\s*,(?!\d{3}(?!\d))\s*|(?:(?<=\d)|(?<=\p{L}{2}))\.\s+|;\s*/u).map((p) => p.trim()).filter(Boolean);
  const kept: string[] = [];
  let labelled = false;
  parts.forEach((part, n) => {
    const first = n === 0 && !opts.all;
    const linkHere = part.includes("\u0001");
    const clean = part.replace(/\s*\u0001\s*/g, " ").trim();
    if (first) {
      kept.push(clean);
      return;
    }
    // "label: value"
    const colon = clean.match(/^([^:：]{1,30}?)\s*[:：]\s*(.+)$/);
    // A label is words, not a time ("at 8: 30"); Franco digits inside a word ("3enwan") are letters.
    if (colon && !/(?:^|\s)\d+(?:\s|$)/.test(colon[1]!) && colon[1]!.trim().split(/\s+/).length <= 3 && !WHEN.test(colon[1]!)) {
      const label = colon[1]!.trim();
      const value = colon[2]!.trim().replace(/[.!]+$/, "");
      const key = keyOf(label) ?? label.replace(/^(?:ال|el |the )/i, "").toLowerCase();
      // A labelled link ("link: https://…") was already taken above.
      if (!linkHere && value) details.push({ key: PHONE.test(value) && key !== "code" ? "phone" : key, value });
      labelled = true;
      return;
    }
    if (linkHere) {
      if (clean) kept.push(clean);
      return;
    }
    const bare = clean.match(BARE);
    if (bare && !WHEN.test(bare[2]!)) {
      const key = keyOf(bare[1]!.replace(/ is$/i, "")) ?? (PHONE.test(bare[2]!) ? "phone" : null);
      if (key) {
        details.push({ key: PHONE.test(bare[2]!) && key !== "code" ? "phone" : key, value: bare[2]!.replace(/[.!]+$/, "").trim() });
        labelled = true;
        return;
      }
    }
    // A number alone in its part ("his number is 0112…" said another way): a phone.
    const phone = clean.match(PHONE);
    if (phone && clean.replace(phone[0], "").trim().split(/\s+/).filter(Boolean).length <= 4 && !WHEN.test(clean.replace(phone[0], ""))) {
      details.push({ key: "phone", value: phone[0] });
      labelled = true;
      return;
    }
    // A short part after a labelled one, with no time in it ("…، الدور التالت"): a note.
    if (labelled && !WHEN.test(clean) && clean.split(/\s+/).length <= 6) {
      details.push({ key: "note", value: clean.replace(/[.!]+$/, "") });
      return;
    }
    kept.push(clean);
  });
  // A phone number inside the plan's own words ("فكرني اكلم السباك بكرة 11 رقمه 0101…").
  if (!details.some((d) => d.key === "phone") && kept.length) {
    const head = kept[0]!;
    const m = head.match(new RegExp(`(?:\\s|^)(?:رقمه|رقمها|تليفونه|تليفونها|rakamo|rakamha|(?:his|her) number is)\\s+(${PHONE.source})`, "i"));
    if (m) {
      details.push({ key: "phone", value: m[1]! });
      kept[0] = head.replace(m[0], "").trim();
    }
  }
  return { details: details.slice(0, MAX_DETAILS), rest: kept.join("، ") };
}
