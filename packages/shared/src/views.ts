import { z } from "zod";
import { fold } from "./understand/text";

/**
 * Views in words and templates (step 3 of "every feature fully flexible", 2026-11-28).
 * - A view: "وريني مصاريف الأكل الشهر ده", "what does Omar owe me", "pin my week's plans on today".
 *   Read by code; the answer is worked out by code too (apps/api/src/views), and a pinned one shows on Today.
 * - A template: "اعمل قالب لشنطة المدرسة: كراسات، أقلام" saves a named checklist;
 *   "استخدم قالب شنطة المدرسة بكرة 7" makes its things as plans.
 * Pure.
 */

export const VIEW_SUBJECTS = ["spending", "debts", "plans", "tasks", "lists"] as const;
export const VIEW_PERIODS = ["today", "tomorrow", "week", "month", "last_month"] as const;

export const SavedView = z.object({
  subject: z.enum(VIEW_SUBJECTS),
  period: z.enum(VIEW_PERIODS).nullable().default(null),
  person: z.string().trim().min(1).max(60).nullable().default(null),
  section: z.string().trim().min(1).max(60).nullable().default(null),
});
export type SavedView = z.infer<typeof SavedView>;

/** At most this many views pinned on Today. */
export const MAX_PINNED_VIEWS = 4;

export const PinnedView = SavedView.extend({ id: z.string() });
export type PinnedView = z.infer<typeof PinnedView>;

/** A pinned view with its answer, as GET /views sends it. */
export const ViewAnswer = z.object({
  id: z.string(),
  view: SavedView,
  /** Short name ("Food · this month"). */
  label: z.string(),
  /** The answer in a few words ("EGP 1,250", "3 plans"). */
  value: z.string(),
  /** Where tapping it goes. */
  route: z.string(),
});
export type ViewAnswer = z.infer<typeof ViewAnswer>;

export function readPinnedViews(json: unknown): PinnedView[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((v) => {
    const p = PinnedView.safeParse(v);
    return p.success ? [p.data] : [];
  }).slice(0, MAX_PINNED_VIEWS);
}

export const sameView = (a: SavedView, b: SavedView) =>
  a.subject === b.subject && a.period === b.period && fold(a.person ?? "") === fold(b.person ?? "") && fold(a.section ?? "") === fold(b.section ?? "");

export interface FoundView {
  view: SavedView;
  pin: boolean;
}

const B = "(?:^|[\\s،,.!?؟])";
const E = "(?=$|[\\s،,.!?؟])";
const w = (alts: string) => new RegExp(`${B}(?:${alts})${E}`, "i");

// Where a pinned view goes: these words name the Today screen, not a period.
const TARGET = /\s*(?:علي|على|ع|في|فى|on|to|in|3ala|fel|fi)\s+(?:(?:my\s+)?(?:home(?:\s*screen)?|today(?:\s*screen)?|main\s+screen)|(?:ال)?شاشه\s+(?:ال)?رئيسيه|(?:الصفحه\s+)?(?:ال)?رئيسيه|النهارده|el\s*naharda|naharda|el\s+home)(?=$|[\s،,.!?؟])/gi;
const PIN = /(?:^|\s)(?:ثبت|ثبتلي|ثبتي|ثبتيلي|سبت|سبتلي|pin|pinned|keep\s+.*\s+pinned|sabbet|sabbetly|tabbet|always\s+show|خلي\s+.*\s+(?:تظهر|يظهر|تبان|يبان)\s+دايما|حط\s+.*(?:علي|على)\s+(?:النهارده|الرئيسيه))(?=$|[\s،,.!?؟])/i;
/** "مين عليه الدور": whose turn, not a debt. */
const ASK_TURN_WORDS = /(?:^|\s)(?:الدور|el dor|turn)(?:\s|$)/;
const PIN_FALSE = /(?:^|\s)pin\s+(?:code|el\s+visa|el\s+card|number|nseeto|nesito|nsito|el\s+bank)|(?:^|\s)(?:الرقم|رقم)\s+السري/i;
const SHOW = w("kam|2ad eh|ad eh|وريني|وريلي|ورينى|اعرضلي|اعرض|اعرضي|ورني|show me|show|warini|wareny|warriny|3ardly|e3redly|كام|قد ايه|بكام|how much|what|what's|whats|what does|which|ايه|اي|eh|ehh|إيه|عندي ايه|3andy eh|list my|see");

/** Money views need a real ask ("كام", "how much", "show me"): "ايه رأيك في مصاريف الجامعة" is chat. */
const SHOW_STRONG = w("kam|2ad eh|ad eh|وريني|وريلي|ورينى|اعرضلي|اعرض|اعرضي|ورني|show me|show|warini|wareny|warriny|3ardly|e3redly|كام|قد ايه|بكام|how much|what does|what do i owe|what did i spend|list my");
const SPEND = w("مصاريف|مصروف|مصروفات|صرفت|صرفنا|صرف|spent|spend|spending|expenses|masaref|masarif|sraft|saraft");
const DEBT = w("عليه|عليها|عليهم|بيني وبين|بينا وبين|owe|owes|owed|3aleh|3aleha|3alehom|beny w ben|beny we ben|el 7esab elly beny w ben|الحساب اللي بيني وبين");
const PLANS = w("مواعيد|مواعيدي|مواعيدى|مشاويري|جدولي|plans|my plans|schedule|my schedule|mawa3id|mawa3idy|mawa3edy|ما عندي|what do i have|what's on|whats on|عندي ايه|3andy eh|elly 3andy|eh elly 3andy");
const TASKS = w("المهام|مهام|مهامي|المهمات|tasks|task|el maham|mahamy");
const LISTS = w("القايمه|القائمه|قايمه|قايمتي|الليسته|ليسته|list|shopping list|grocery list|el list|el ayma|ayma");

const PERIODS: [SavedView["period"], RegExp][] = [
  ["last_month", w("الشهر اللي فات|الشهر الي فات|الشهر الماضي|last month|el shahr elly fat|el shahr ely fat")],
  ["tomorrow", w("بكره|بكرا|tomorrow|bokra|bukra")],
  ["week", w("الاسبوع ده|الاسبوع دا|الاسبوع|this week|week|week's|weeks|el esbo3 da|el esbo3|esbo3")],
  ["month", w("الشهر ده|الشهر دا|الشهر|this month|month|el shahr da|el shahr")],
  ["today", w("النهارده|النهاردة|today|tonight|el naharda|naharda|enharda")],
];

const NOISE = new Set([
  ...["وريني", "وريلي", "اعرضلي", "اعرض", "show", "me", "my", "the", "a", "what", "what's", "does", "do", "did", "i", "how", "much", "is", "on", "for", "in", "of", "to", "warini", "wareny", "eh", "ايه", "كام", "قد", "بكام", "عليا", "علي", "على", "ع", "في", "من", "اللي", "الي", "pin", "pinned", "keep", "always", "ثبت", "ثبتلي", "سبت", "sabbet", "حط", "خلي", "دايما", "طول", "تظهر", "يظهر", "home", "today", "el", "w", "we", "and", "و", "ده", "دا", "da", "this", "fat", "فات", "اللي", "elly", "ely", "قد", "money", "فلوس", "felos", "?", "؟", "please", "plz", "لو", "سمحت", "zaki", "زكي", "مين", "who", "meen", "حد", "anyone", "someone"],
]);

const clean = (s: string) => s.replace(/[?؟!.,،:"“”]+/g, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => clean(s).split(" ").filter(Boolean);

/** A name in a few words: drop noise words and keep the first real word (two for "Dr. X"). */
function nameIn(s: string): string | null {
  const ws = words(s).filter((x) => !NOISE.has(fold(x)));
  if (!ws.length) return null;
  const first = ws[0]!.replace(/^(?:لـ|ل)(?=[؀-ۿ]{2,})/, "");
  return first.length >= 2 && !/^\d/.test(first) ? first : null;
}

function periodOf(f: string): SavedView["period"] {
  for (const [p, re] of PERIODS) if (re.test(f)) return p;
  return null;
}

function stripPeriods(s: string): string {
  let out = ` ${s} `;
  for (const [, re] of PERIODS) out = out.replace(new RegExp(re.source, "gi"), " ");
  return out;
}

function spendSection(t: string): string | null {
  const f = clean(fold(stripPeriods(t)));
  // "spending on X", "spent on X", "صرفت كام على X", "مصاريف X", "masaref X".
  const m =
    f.match(/(?:spen(?:t|d|ding)|expenses)\b.*?\b(?:on|for)\s+(?:the\s+|my\s+)?([a-z؀-ۿ][\p{L}\s]{1,30})$/u) ??
    f.match(/(?:spen(?:t|d|ding))\s+(?:on\s+)?(?:the\s+|my\s+)?([a-z][a-z\s]{1,30})\s*$/) ??
    f.match(/(?:صرفت|صرفنا)\s+(?:كام|قد ايه)?\s*(?:علي|على|ع|في)\s+([؀-ۿ][؀-ۿ\s]{1,30})/) ??
    f.match(/(?:^|\s)(?:مصاريف|مصروف|مصروفات|masaref|masarif)\s+([؀-ۿa-z][\p{L}\s]{0,30})/u);
  if (!m) return null;
  const ws = words(m[1]!).filter((x) => !NOISE.has(x) && !/^(?:last|this|month|week|el|ال)$/.test(x));
  if (!ws.length) return null;
  const head = ws.slice(0, /^(?:the|my)$/.test(ws[0]!) ? 2 : 1).join(" ");
  // Keep the user's spelling (with hamza) for Arabic words.
  const orig = clean(t).split(" ").find((x) => fold(x) === head);
  return orig ?? head;
}

function debtPerson(t: string): string | null {
  const f = fold(stripPeriods(t));
  const pick = (re: RegExp) => {
    const m = f.match(re);
    if (!m) return null;
    const n = nameIn(m[1]!);
    if (!n) return null;
    return clean(t).split(" ").find((x) => fold(x) === n || fold(x).replace(/^(?:لـ|ل)/, "") === n) ?? n;
  };
  return (
    pick(/(?:بيني وبين|بينا وبين|beny w ben|beny we ben)\s+(\S+)/) ??
    pick(/(?:does|did)\s+(\S+)\s+owe/) ??
    pick(/owe\s+(\S+)/) ??
    pick(/(\S+)\s+owes/) ??
    pick(/(\S+)\s+(?:عليه|عليها|عليهم|3aleh|3aleha|3alehom)(?:\s|$)/) ??
    pick(/(?:اللي|الي|elly)\s+(?:علي|على|3ala)\s+(\S+)/)
  );
}

function taskPerson(t: string): string | null {
  const f = fold(t);
  const m =
    f.match(/(?:طلبتها|طلبتهم|طلبت|اديتها|اديتهم|اديت|ادتها|اديته)\s+(?:من\s+|ل)?(\S+)/) ??
    f.match(/(?:gave|asked|assigned(?:\s+to)?|gave to)\s+(\S+)/) ??
    f.match(/(?:to|for)\s+([a-z]\S+)\s*$/);
  if (!m) return null;
  const n = nameIn(m[1]!);
  if (!n || /^(?:me|ana|انا|عليا)$/.test(n)) return null;
  return clean(t).split(" ").find((x) => fold(x) === n || fold(x).replace(/^(?:لـ|ل)/, "") === n)?.replace(/^(?:لـ|ل)(?=[؀-ۿ]{2,})/, "") ?? n;
}

/** The view one message asks for, or null. A number in it means the user is recording, not asking. */
export function parseView(text: string): FoundView | null {
  const f0 = fold(text);
  if (PIN_FALSE.test(f0) || ASK_TURN_WORDS.test(f0)) return null;
  const pin = PIN.test(f0) || (/(?:^|\s)(?:دايما|علي طول|على طول|always)(?:\s|$)/.test(f0) && TARGET.test(f0));
  TARGET.lastIndex = 0;
  const t = text.replace(TARGET, " ");
  const f = fold(t);
  // Amounts mean a record ("صرفت 300 على الأكل", "أحمد عليه 500"); a clock or a date doesn't count here.
  if (/(?<![:\d])\d{2,}(?![:\d])/.test(f.replace(/\d{1,2}(?::\d\d)?\s*(?:am|pm|ص|م)\b/g, ""))) return null;
  if (/(?:^|\s)(?:ضيف|ضيفي|زود|اكتب|سجل|add|dif|zawed|sagel|fakarny|فكرني|remind)(?:\s|$)/.test(f)) return null;
  // A question, a show word, a pin, or a message that is only the thing's name ("المهام اللي اديتها لملك").
  const asks = pin || SHOW.test(f) || /[?؟]\s*$/.test(text.trim()) || /^(?:المهام|مهامي|مواعيدي|مواعيد|مصاريف|مصروفات|tasks|my tasks|my plans|masaref|mawa3idy)(?:\s|$)/.test(f.trim());
  if (!asks) return null;

  let subject: SavedView["subject"] | null = null;
  if (SPEND.test(f)) subject = "spending";
  else if (TASKS.test(f)) subject = "tasks";
  else if (DEBT.test(f) || (pin && /(?:اللي|الي|elly)\s+(?:علي|على|3ala)\s+\S+/.test(f))) subject = "debts";
  else if (PLANS.test(f)) subject = "plans";
  else if (LISTS.test(f)) subject = "lists";
  if (!subject) return null;
  if ((subject === "spending" || subject === "debts") && !pin && !SHOW_STRONG.test(f) && !/[?؟]\s*$/.test(text.trim()) && !/^(?:مصاريف|مصروفات|masaref)(?:\s|$)/.test(f.trim())) return null;

  const period = subject === "lists" || subject === "debts" || subject === "tasks" ? null : periodOf(f);
  const view: SavedView = { subject, period, person: null, section: null };
  if (subject === "spending") view.section = spendSection(t);
  if (subject === "debts") {
    view.person = debtPerson(t);
    if (!view.person) return null;
  }
  if (subject === "tasks") view.person = taskPerson(t);
  return { view, pin };
}

// ---------- templates ----------

export const MAX_TEMPLATE_ITEMS = 20;

export const Template = z.object({
  id: z.string(),
  name: z.string(),
  items: z.array(z.string()),
});
export type Template = z.infer<typeof Template>;

export interface FoundTemplate {
  name: string;
  items: string[];
}

const TPL_WORD = /(?:^|\s)(?:قالب|القالب|template|checklist|check list|ليسته جاهزه|ليستة جاهزة|قايمه جاهزه|قائمه جاهزه|قايمة جاهزة)(?=$|[\s:،,"])/i;
const SAVE_VERB = /^\s*(?:اعمل|اعملي|اعملّي|عملي|احفظ|احفظي|سجل|save|create|make|new|add|e3mel|e3mly|e3meli|ehfaz|7afaz)(?=\s)/i;
const NAME_LEAD = /^(?:(?:a|an|the|new|my)\s+)*(?:(?:لـ|ل)(?=[؀-ۿ])|(?:لل)(?=[؀-ۿ])|اسمها\s+|اسمه\s+|بعنوان\s+|called\s+|named\s+|for\s+(?:the\s+)?|lel\s+|le\s+|l\s+|esmaha\s+|esmo\s+)/i;

/** "اعمل قالب لشنطة المدرسة: كراسات، أقلام، سندوتش" → a template to save, or null. */
export function parseTemplateSave(text: string): FoundTemplate | null {
  const at = text.search(/[:：]/);
  if (at < 0) return null;
  const head = text.slice(0, at).trim();
  const tail = text.slice(at + 1);
  const items = tail.split(/\s*[،,\n]\s*/).map((s) => s.replace(/^(?:and|w|و)\s+/i, "").replace(/[.!]+$/, "").trim()).filter(Boolean);
  if (items.length < 2 || items.length > MAX_TEMPLATE_ITEMS || items.some((i) => i.length > 80)) return null;
  const hasWord = TPL_WORD.test(fold(head));
  const verb = SAVE_VERB.test(fold(head));
  if (!hasWord && !(verb && /^\s*(?:احفظ|احفظي|save|ehfaz)/i.test(fold(head)))) return null;
  let name = head.replace(SAVE_VERB, " ").trim();
  name = name.replace(/(?:^|\s)(?:a\s+)?(?:قالب|template|checklist|check list|ليستة جاهزة|ليسته جاهزه|قايمة جاهزة|قايمه جاهزه|قائمة جاهزة)(?=$|\s)/i, " ").trim();
  for (let i = 0; i < 2; i++) name = name.replace(NAME_LEAD, (m) => (/^لل/.test(m) ? "ال" : "")).trim();
  name = name.replace(/^["“”']+|["“”']+$/g, "").trim();
  if (!name || name.length > 60) return null;
  return { name, items };
}

export interface TemplateUse {
  template: { name: string; items: string[] };
}

/** Cheap check before loading the user's templates: could this message use one? */
export const mayUseTemplate = (text: string) => !/[:：]/.test(text) && (TPL_WORD.test(fold(text)) || USE_WORD.test(fold(text)));

const USE_WORD = /(?:^|\s)(?:استخدم|استخدمي|طبق|طبقي|طبقلي|ابدا|ابدأ|شغل|عايز|عايزه|عاوز|عاوزه|use|run|start|apply|open|esta5dem|tabba2|ebda2)(?=\s)/i;

/** "استخدم قالب شنطة المدرسة بكرة 7": which saved template, or null. `match(text, name)` decides a name match. */
export function parseTemplateUse(text: string, templates: { name: string; items: string[] }[], match: (text: string, name: string) => boolean): TemplateUse | null {
  if (!templates.length || /[:：]/.test(text)) return null;
  const f = fold(text);
  const signal = TPL_WORD.test(f) || USE_WORD.test(f);
  if (!signal) return null;
  // The longest name first, so "روتين الصبح" wins over "الصبح".
  const sorted = [...templates].sort((a, b) => b.name.length - a.name.length);
  for (const t of sorted) {
    const bare = t.name.replace(/^ال(?=[؀-ۿ]{3,})/, "");
    if (match(text, t.name) || (bare !== t.name && match(text, bare))) {
      // A use word alone ("I want …") needs the template word or a use verb besides the name.
      return { template: t };
    }
  }
  return null;
}
