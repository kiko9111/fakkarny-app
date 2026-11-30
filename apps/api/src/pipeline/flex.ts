import {
  findDetails,
  fold,
  parseTemplateSave,
  parseTemplateUse,
  parseView,
  parseWhen,
  resolveTimes,
  parseRotation,
  isPlainInterval,
  localOf,
  parseRepeat,
  ruleFrom,
  ruleOccurrences,
  zonedInstant,
  type AppAction,
  type CreateItemAction,
  type FriendResponse,
  type ItemMoney,
  type RepeatRule,
  type RepeatSpec,
} from "@fakkarni/shared";

/**
 * Step 3b″ of the conversation (2026-11-28, "every feature fully flexible"): what one message
 * says beyond a single time or amount, read by code for the model's turn and the rule engine's
 * alike (the model's output schema has no room to spare, and code does the math):
 *  - part of a debt paid back ("أحمد رجعلي 500 من الـ2000") becomes a payment, not a settle;
 *  - a debt paid in instalments ("هترجعهم على 3 شهور") gets a monthly reminder that pays one each time;
 *  - a recurring bill ("النت 300 كل شهر يوم 5") becomes a repeating reminder that logs it when paid;
 *  - a repeat rule ("كل حد وتلات", "يوم 1 كل شهر", "لمدة 5 أيام") goes on what the turn creates.
 * Pure: same input, same output; the eval (evals/flex) runs exactly this.
 */

type Actions = Pick<FriendResponse, "create_items" | "update_items"> & { app_actions?: AppAction[]; ask?: string | null };

export interface FlexOpen {
  id: string;
  type: string;
  title: string;
  debt_person?: string | null;
  debt_amount?: number | null;
  debt_direction?: "owed_to_me" | "i_owe" | null;
  money?: ItemMoney | null;
  repeating?: boolean;
}

export interface FlexInput {
  text: string;
  /** Local "YYYY-MM-DDTHH:mm". */
  nowLocal: string;
  openItems: FlexOpen[];
  /** The user's working days (Egypt Sun–Thu). */
  workdays?: number[];
  lang?: "ar" | "en";
  /** The user's saved templates (step 3). */
  templates?: { name: string; items: string[] }[];
}

// ---------- names across scripts ----------

const AR: Record<string, string> = { ب: "b", ت: "t", ث: "t", ج: "g", ح: "h", خ: "k", د: "d", ذ: "z", ر: "r", ز: "z", س: "s", ش: "s", ص: "s", ض: "d", ط: "t", ظ: "z", غ: "g", ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n", ه: "h" };
const skel = (s: string) => {
  const x = fold(s).replace(/\s+/g, "");
  const k = /[؀-ۿ]/.test(x)
    ? [...x].map((ch, i) => (ch === "ه" && i > 0 ? "" : AR[ch] ?? "")).join("")
    : x.replace(/kh|5/g, "k").replace(/sh/g, "s").replace(/7/g, "h").replace(/q/g, "k").replace(/j/g, "g").replace(/[^a-z]/g, "").replace(/(?!^)h/g, "").replace(/[aeiouyw]/g, "");
  return k.replace(/(.)\1+/g, "$1");
};
const stripLead = (w: string) => w.replace(/^(?:ل|لـ|و|وال|ال|بال)(?=[؀-ۿ]{3,})/, "").replace(/^(?:le|l|w)(?=[a-z]{3,})/, "");
/** Does the message name this person (any script, "لأحمد", "Ahmed")? */
export function mentions(text: string, person: string): boolean {
  const f = fold(text);
  const p = fold(person);
  if (f.includes(p)) return true;
  const parts = person.split(/\s+/).filter((w) => w.length >= 2);
  const words = f.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return parts.every((part) => words.some((w) => {
    const a = skel(stripLead(w));
    const b = skel(part);
    return a.length >= 2 && (a === b || (b.length >= 3 && a.startsWith(b)));
  }));
}

// ---------- amounts ----------

const num = (s: string) => Number(s.replace(/[,٬،]/g, ""));
/** Numbers in the message with where they stand, ignoring clock times ("8:30", "الساعة 5"). */
function amounts(text: string): { value: number; at: number; before: string }[] {
  const f = fold(text);
  const out: { value: number; at: number; before: string }[] = [];
  for (const m of f.matchAll(/(?<![\p{L}\d])(\d[\d,]*(?:\.\d+)?)(?:\s*(k\b|الف|آلاف|الاف|alf\b|thousand))?(?![\p{L}\d])/gu)) {
    const at = m.index ?? 0;
    const before = f.slice(Math.max(0, at - 14), at);
    const after = f.slice(at + m[0].length, at + m[0].length + 3);
    if (/(?:^|\s)(?:الساعه|الساعة|sa3a|at|el sa3a|يوم|yom|youm|on the|the)\s*$/.test(before) || /^\s*[:/]/.test(after) || /^(?:st|nd|rd|th|am|pm|ص|م\b)/.test(after.trim())) continue;
    if (/[:/]\s*$/.test(before)) continue;
    // "كل 3 أيام", "for 10 days", "4 times": a count, not money.
    if (/(?:^|\s)(?:كل|kol|koll|every|each|for|لمده|مده|modet)\s*$/.test(before)) continue;
    // "300 يوم 5": "يوم" with a number after it is the date, so 300 is still an amount.
    if (/^\s*(?:يوم|yom|youm)\s+\d/.test(f.slice(at + m[0].length, at + m[0].length + 12))) {
      let value = num(m[1]!);
      if (m[2]) value *= 1000;
      if (value > 0) out.push({ value, at, before });
      continue;
    }
    if (/^\s*(?:مرات|مره|marat|times|ايام|يوم|days?|weeks?|اسابيع|شهور|اشهر|months?|ساعات|hours?|اقساط|instalments?|installments?|shohor|ayam)(?![\p{L}])/u.test(f.slice(at + m[0].length, at + m[0].length + 16))) continue;
    let value = num(m[1]!);
    if (m[2]) value *= 1000;
    if (value > 0) out.push({ value, at, before });
  }
  return out;
}

const PAY = /رجع|رجعلي|رجعتلي|رجعت|دفع|دفعت|دفعتله|دفعتلها|دفعتلي|ادفعت|ادالي|اداني|اديت|اديته|اديتها|اديتله|ادتني|سدد|سددت|edany|edani|eday|edeet|edet|edit|adeet|edetlo|raga3|rag3|dafa3|paid|gave|returned|repaid|sadad/;
const PART = /من ال|من الـ|جزء|حته|الباقي|باقي|لسه|of the|out of|so far|still owes|still|left|the rest|part of|mn el|men el|من اللي|من الفلوس|من فلوس|of what/;
/** Paying is in the past: "هترجعهم بكرة", "لازم أرجع", "will pay" are plans, not payments. */
const LATER = /(?:^|\s)(?:هرجع|هترجع|هيرجع|حرجع|حترجع|حيرجع|ارجع|يرجع|ترجع|هدفع|هيدفع|هتدفع|ادفع|يدفع|تدفع|هسدد|هيسدد|اسدد|يسدد|لازم|المفروض|will|going to|have to|need to|must|should|has to|hayraga3|haraga3|hadfa3|hayedfa3|lazem|bokra|بكره|بكرة)(?=\s|$)/;

function payment(a: Actions, input: FlexInput): Actions | null {
  const f = fold(input.text);
  if (!PAY.test(f) || LATER.test(f) || /[?؟]\s*$/.test(input.text)) return null;
  const debts = input.openItems.filter((o) => o.type === "debt" && o.debt_person && o.debt_amount);
  const settled = new Set(a.update_items.filter((u) => u.status === "done").map((u) => u.id));
  const debt = debts.find((d) => settled.has(d.id)) ?? debts.find((d) => mentions(input.text, d.debt_person!));
  if (!debt) return null;
  // The engine read a new loan with that person: a payment only when the words say part of one.
  if (!settled.has(debt.id) && !PART.test(f)) return null;
  const nums = amounts(input.text);
  // The amount paid is the first number that is not the total ("من الـ2000") or what is left ("والباقي 500").
  const paid = nums.find((n) => !/(?:^|\s)(?:من ال|من الـ|من|of the|of|out of|mn el|men el|والباقي|الباقي|باقي|left|the rest)\s*$/.test(n.before) && !/(?:^|\s)(?:من|mn|men)\s*ال$/.test(n.before));
  if (!paid) return null;
  if (paid.value >= debt.debt_amount!) return null; // all of it: a settle, as before
  if (!PART.test(f) && !nums.some((n) => n.value === debt.debt_amount) && paid.value >= debt.debt_amount!) return null;
  const same = (p?: string | null) => Boolean(p && (mentions(p, debt.debt_person!) || mentions(debt.debt_person!, p)));
  return {
    ...a,
    create_items: a.create_items.filter((i) => !(i.type === "debt" && same(i.debt?.person))),
    update_items: a.update_items.filter((u) => u.id !== debt.id),
    app_actions: [
      ...(a.app_actions ?? []).filter((x) => !(["daftar_settle", "daftar_add", "daftar_payment"].includes(x.kind) && (same(x.person) || x.ref === debt.id))),
      { kind: "daftar_payment", person: debt.debt_person!, amount: paid.value, ref: debt.id },
    ],
  };
}

// ---------- instalments ----------

const OVER = /(?:علي|على|3ala|over|ala)\s+\S+\s+(?:شهور|اشهر|اقساط|مرات|دفعات|months|instalments|installments|payments|shohor|a2sat)|اقساط|instalments|installments|كل شهر|a month|per month|monthly|kol shahr|(?:علي|على|3ala)\s+(?:شهرين|shahrein|shahreen)/;
const COUNT_WORDS: Record<string, number> = { اتنين: 2, تلات: 3, تلاته: 3, ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, تمن: 8, تسع: 9, عشر: 10, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const countOf = (w?: string) => (w ? (/^\d+$/.test(w) ? +w : (COUNT_WORDS[w] ?? null)) : null);

function instalments(start: Actions, input: FlexInput): Actions | null {
  let a = start;
  const f = fold(input.text);
  let debtItem = a.create_items.find((i) => i.type === "debt" && i.debt);
  // A loan the engine missed ("est3alaft 3000 men 3amr ..."): the borrow word, the amount and the person.
  if (!debtItem && !(a.app_actions ?? []).some((x) => x.kind === "daftar_add") && OVER.test(f)) {
    const borrowed = /اتسلفت|استلفت|استعلفت|est3alaft|estalaft|et salaft|etsalaft|borrowed/.test(f);
    const lent = /(?:^|\s)(?:سلفت|salaft|sallaft|lent)(?=\s)/.test(f);
    const total = amounts(input.text)[0]?.value;
    const who = input.text.match(borrowed ? /(?:^|\s)(?:من|men|mn|from)\s+((?!\d+(?:\s|$))[\p{L}\d][\p{L}\d]{1,20})/u : /(?:سلفت|salaft|sallaft|lent)\s+([\p{L}][\p{L}\d]{1,20})/u)?.[1];
    if ((borrowed || lent) && total && who) {
      const person = who.replace(/^(?:ل|لـ|le|l)(?=\p{L}{3,})/u, "");
      const direction = borrowed ? "i_owe" : "owed_to_me";
      const fr = /[a-z]/i.test(person) && !/[\u0600-\u06ff]/.test(input.text);
      debtItem = { type: "debt", title: fr ? `${person} ${total}` : direction === "i_owe" ? `عليا ${total} لـ${person}` : `${person} عليه ${total}`, debt: { person, amount: total, direction } };
      a = { ...a, create_items: [...a.create_items, debtItem] };
    }
  }
  const card = (a.app_actions ?? []).find((x) => x.kind === "daftar_add" && x.person && x.amount);
  // An open debt paid over months ("كريم هيرجع الألف على شهرين"): the debt the message names.
  if (!debtItem && !card && OVER.test(f)) {
    const open = input.openItems.find((o) => o.type === "debt" && o.debt_person && o.debt_amount && mentions(input.text, o.debt_person));
    if (open) debtItem = { type: "debt", title: open.title, debt: { person: open.debt_person!, amount: open.debt_amount!, direction: open.debt_direction ?? "owed_to_me" } };
  }
  let person = debtItem?.debt?.person ?? card?.person;
  if (person && /^\d+$/.test(person)) person = input.text.match(/(?:^|\s)(?:من|men|mn|from|لـ|to)\s*([\p{L}][\p{L}\s]{1,20}?)(?=\s+(?:\d|ه|ه?ر?جع|هسدد|will|he|she|paying|على|3ala|over))/u)?.[1]?.trim() ?? person;
  const total = debtItem?.debt?.amount ?? card?.amount ?? null;
  const direction = debtItem?.debt?.direction ?? card?.direction ?? "owed_to_me";
  if (!person || !total) return null;
  let count: number | null = null;
  let each: number | null = null;
  const over = f.match(/(?:^|\s)(?:علي|على|ع|3ala|over|in|ala)\s+(\d{1,2}|[^\s]+)\s+(?:شهور|اشهر|شهر|اقساط|قسط|مرات|دفعات|months?|instalments?|installments?|payments?|shohor|shhor|a2sat|marat)/);
  if (over) count = countOf(over[1]);
  if (!count && /(?:علي|على|3ala|over)\s+(?:شهرين|shahrein|shahreen)/.test(f)) count = 2;
  const monthly = f.match(/(\d{1,2})\s+(?:monthly\s+)?(?:instalments?|installments?|payments?|اقساط|قسط|a2sat)/);
  if (!count && monthly) count = +monthly[1]!;
  if (!count && /(?:علي|على|3ala|over)\s+(?:سنه|a year|sana|one year)/.test(f)) count = 12;
  const per = f.match(/(\d[\d,]*)\s*(?:كل شهر|في الشهر|بالشهر|a month|per month|monthly|kol shahr|fel shahr|each month|every month)/);
  if (per) each = num(per[1]!);
  if (!count && each && each < total) count = Math.ceil(total / each);
  if (!count || count < 2 || count > 60) return null;
  // Already paid in instalments (an open instalment reminder for this person): no second one.
  if (input.openItems.some((o) => o.money?.kind === "instalment" && o.money.person && mentions(o.money.person, person!))) return null;
  each = each ?? Math.round((total / count) * 100) / 100;
  const first = monthLater(input.nowLocal);
  const rule = ruleFrom({ ...EMPTY_SPEC, freq: "month", count }, first, input.nowLocal.slice(0, 10));
  const en = (input.lang ?? langOf(input.text)) === "en";
  const title = en ? `Instalment ${direction === "i_owe" ? "to" : "from"} ${person}: ${each}` : direction === "i_owe" ? `قسط ${person} ${each}` : `قسط ${person} ${each}`;
  const reminder: CreateItemAction = {
    type: "reminder",
    title,
    remind_at_local: first,
    repeat_rule: rule,
    money: { kind: "instalment", amount: each, person, direction, section: null },
  };
  // Any repeat the model added for the same words gives way to the instalment reminder.
  const fixed = a.create_items.map((i) => (i === debtItem && i.debt && i.debt.person !== person ? { ...i, title: i.title.replace(i.debt.person, person!), debt: { ...i.debt, person: person! } } : i));
  return { ...a, create_items: [...fixed.filter((i) => i.type === "debt" || i.type === "note" || !(i.repeat_every_minutes || i.repeat_rule)), reminder] };
}

const EMPTY_SPEC: RepeatSpec = { freq: "month", every: 1, days: [], month_day: null, nth: null, month: null, until: null, for_days: null, count: null, skip: [], times: [] };

function monthLater(nowLocal: string): string {
  const y = +nowLocal.slice(0, 4);
  const m = +nowLocal.slice(5, 7);
  const d = +nowLocal.slice(8, 10);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, dim)).padStart(2, "0")}T10:00`;
}

const langOf = (t: string): "ar" | "en" => (/[؀-ۿ]/.test(t) || /[a-z][2357][a-z]|\b(?:kol|fakarny|el|yom|shahr)\b/i.test(t) ? "ar" : "en");

// ---------- bills ----------

const MONEY_HINT = /(?:^|\s)(?:ادفع|هدفع|ندفع|pay|adfa3|nedfa3)(?=\s)|جنيه|جنية|ج\b|egp|pounds?|le\b|اشتراك|فاتوره|subscription|bill|rent|ايجار|مصروف|قسط|fees|masroof|eshterak|fatoora|ega?r/;
const BILL_FILLER = /^(?:is|are|=|costs?|ب|بـ|حوالي|تقريبا|about|around|el|ال)$/;

function bill(a: Actions, input: FlexInput, spec: RepeatSpec): Actions | null {
  if (a.create_items.some((i) => i.type === "debt") || (a.app_actions ?? []).some((x) => x.kind.startsWith("daftar_"))) return null;
  if (spec.freq === "hour") return null;
  if (REMIND.test(fold(input.text)) && !MONEY_HINT.test(fold(input.text))) return null;
  const nums = amounts(input.text);
  if (!nums.length) return null;
  const amount = nums[0]!.value;
  if (amount < 5) return null;
  // "كل اتنين ٧ بالليل درس سليم": a small number with no money word is a time, not a bill.
  if (amount <= 24 && !MONEY_HINT.test(fold(input.text))) return null;
  // What it is: the words before the amount, else the words after it up to the repeat.
  const words = input.text.replace(/[،,.!?؟]/g, " ").split(/\s+/).filter(Boolean);
  const at = words.findIndex((w) => fold(w).includes(String(amount)) || num(fold(w)) === amount);
  let what = words.slice(0, Math.max(0, at)).filter((w) => !BILL_FILLER.test(fold(w).toLowerCase()));
  if (!what.length) what = words.slice(at + 1).filter((w) => !BILL_FILLER.test(fold(w))).slice(0, 3);
  const cut = what.findIndex((w) => /^(?:كل|kol|every|each|monthly|weekly|yearly|a|per)$/i.test(fold(w)));
  if (cut > 0) what = what.slice(0, cut);
  const name = what.join(" ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return null;
  const today = input.nowLocal.slice(0, 10);
  const rule = ruleFrom({ ...spec, times: [] }, `${today}T10:00`, today);
  const first = firstAfter(rule, input.nowLocal);
  const reminder: CreateItemAction = {
    type: "reminder",
    title: `${name} ${amount}`,
    remind_at_local: first,
    repeat_rule: rule,
    money: { kind: "bill", amount, person: null, direction: null, section: null },
  };
  return {
    ...a,
    // Not spent today: the bill is logged each time it is paid. The model's own reminder for it gives way.
    create_items: [...a.create_items.filter((i) => !(i.type === "reminder" || i.type === "task")), reminder],
    app_actions: (a.app_actions ?? []).filter((x) => !(x.kind === "log_money" && x.amount === amount)),
  };
}

/** The first occurrence after now, as local wall-clock (computed with the local time read as UTC). */
function firstAfter(rule: RepeatRule, nowLocal: string): string {
  const now = zonedInstant(nowLocal.slice(0, 10), nowLocal.slice(11, 16), "UTC");
  const [next] = ruleOccurrences(rule, "UTC", new Date(now.getTime() - 60_000), 1);
  if (!next) return nowLocal;
  const p = localOf(next, "UTC");
  return `${p.day}T${p.time}`;
}

// ---------- paying a bill or an instalment from its reminder ----------

/** "خلصت «النت 300» ✅" / "Done «…»" (the notification's Done) or "دفعت النت" for an open item that carries money. */
function paidFromReminder(a: Actions, input: FlexInput): Actions | null {
  const quoted = input.text.match(/[«"]([^»"]{1,120})[»"]/)?.[1];
  const f = fold(input.text);
  const doneWord = /خلصت|خلص|تم|دفعت|دفعته|دفعتها|done|paid|5alast|dafa3t|khalast/.test(f);
  if (!doneWord) return null;
  const item = input.openItems.find((o) => o.money && (quoted ? fold(o.title) === fold(quoted) : mentions(input.text, o.title.replace(/\s*\d[\d.,]*\s*$/, ""))));
  if (!item?.money) return null;
  const m = item.money;
  const act: AppAction =
    m.kind === "instalment"
      ? { kind: "daftar_payment", person: m.person ?? undefined, amount: m.amount }
      : { kind: "log_money", amount: m.amount, money_kind: "expense", note: item.title.replace(/\s*\d[\d.,]*\s*$/, "").slice(0, 200) || item.title.slice(0, 200), ...(m.section ? { section: m.section } : {}) };
  if ((a.app_actions ?? []).some((x) => x.kind === act.kind && x.amount === act.amount)) return null;
  return { ...a, update_items: a.update_items.filter((u) => u.id !== item.id || u.status !== "done"), app_actions: [...(a.app_actions ?? []), act] };
}

// ---------- the repeat rule on what the turn makes ----------

const REMIND = /فكر|فكرني|فكريني|فكرنى|نبه|نبهني|صحيني|منبه|ذكر|remind|alarm|wake|fakar|fakkar|fkr|nabbeh|sa7eeny|sa7any/;

function withRule(a: Actions, input: FlexInput, spec: RepeatSpec): Actions {
  const today = input.nowLocal.slice(0, 10);
  const timed = (i: { type: string }) => i.type === "reminder" || i.type === "task";
  const plain = isPlainInterval(spec);
  const attach = (raw: string | undefined, hasRepeat: boolean) => {
    const local = morningIfBare(raw ?? `${today}T09:00`, input.text);
    if (plain) {
      if (hasRepeat) return null;
      return { repeat_every_minutes: spec.freq === "hour" ? spec.every * 60 : 1440 };
    }
    const first = local ?? `${today}T09:00`;
    const rule = ruleFrom(spec, first, today);
    return { repeat_rule: rule, remind: firstAfter(rule, input.nowLocal) };
  };
  if (a.create_items.some(timed)) {
    return {
      ...a,
      create_items: a.create_items.map((i) => {
        if (!timed(i) || i.repeat_rule) return i;
        const got = attach(i.remind_at_local ?? i.due_at_local, Boolean(i.repeat_every_minutes));
        if (!got) return i;
        if ("repeat_every_minutes" in got) return { ...i, repeat_every_minutes: got.repeat_every_minutes };
        const { repeat_every_minutes: _drop, ...rest } = i;
        return { ...rest, repeat_rule: got.repeat_rule, remind_at_local: got.remind, ...(i.due_at_local ? { due_at_local: got.remind } : {}) };
      }),
    };
  }
  if (a.update_items.length === 1 && !plain) {
    const u = a.update_items[0]!;
    const got = attach(u.remind_at_local ?? u.due_at_local, false);
    if (got && "repeat_rule" in got) return { ...a, update_items: [{ ...u, repeat_rule: got.repeat_rule, remind_at_local: got.remind }] };
  }
  // Nothing made yet (the engine asks for a time a rule doesn't need, or saw no request): a repeat
  // said with something to do becomes a reminder. Wishes ("كل سنة وانت طيب") are not requests.
  const wish = /كل سنه وان|كل سنه وانتم|كل عام وان|kol sana w|kol sana wenta|kol 3am|happy/.test(fold(input.text));
  const anchored = spec.month_day != null || spec.nth != null || spec.month != null || spec.days.length > 0 || repeatClock(input.text) != null;
  if (!wish && !a.create_items.length && !a.update_items.length && !(a.app_actions ?? []).length && (REMIND.test(fold(input.text)) || a.ask === "time" || (!plain && anchored))) {
    const got = attach(undefined, false);
    const title = titleOf(input.text);
    if (!got || !title) return a;
    if ("repeat_every_minutes" in got) return a;
    return { ...a, ask: null, create_items: [{ type: "reminder", title, remind_at_local: got.remind, repeat_rule: got.repeat_rule }] };
  }
  return a;
}

const AM = /(?:^|\s)(?:ص|صباحا|الصبح|الفجر|am|morning|sob7|el sob7|fajr|el fagr)(?=\s|$)|\dam\b|\d\s?ص(?=\s|$)/;
const PM = /(?:^|\s)(?:م|مساء|مساءا|بالليل|الليل|المغرب|العصر|الضهر|الظهر|بعد الضهر|pm|evening|night|tonight|noon|afternoon|bel leil|bellel|bel lel|leil|masa2|el 3asr|el dohr|el maghrib)(?=\s|$)|\dpm\b|\d\s?م(?=\s|$)/;
const WAKE = /صحيني|صحينى|اصحي|اصحى|منبه|alarm|wake|a2om|as7a|sa7eeny|nabbeh|fagr|فجر/;

/**
 * The clock time the message names for a repeat ("الساعة 8", "at 5pm", "... المدرسة 7"), read
 * the way people mean a time that comes back: a morning or evening word decides; else a wake-up
 * is in the morning, 1 to 6 is afternoon, 7 to 11 morning. The engine reads a bare hour as the
 * next one (9 → 21:00 at 10 AM), right for one reminder, wrong for every day.
 */
export function repeatClock(text: string): string | null {
  const f = fold(text).replace(/[،,]/g, " ");
  const m =
    f.match(/(?:الساعه|sa3a|at|el sa3a)\s*(\d{1,2})(?:[:.](\d\d))?\s*(am|pm|ص|م)?(?![\d/])/) ??
    f.match(/(?<![\d/:])(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)(?![\p{L}])/u) ??
    f.match(/(?<![\d/:.])(\d{1,2})(?::(\d\d))?\s*$/) ??
    f.match(/(?<![\d/:.])(\d{1,2}):(\d\d)(?!\d)/);
  if (!m) return null;
  let h = +m[1]!;
  const min = m[2] ? +m[2] : 0;
  if (h > 23 || min > 59) return null;
  if (h <= 12) {
    const am = m[3] === "am" || m[3] === "ص" || (!m[3] && AM.test(f));
    const pm = m[3] === "pm" || m[3] === "م" || (!m[3] && !am && PM.test(f));
    if (pm && h < 12) h += 12;
    else if (am && h === 12) h = 0;
    else if (!am && !pm && !WAKE.test(f) && h >= 1 && h <= 6) h += 12;
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function morningIfBare(local: string, text: string): string {
  const clock = repeatClock(text);
  return clock ? `${local.slice(0, 11)}${clock}` : local;
}

const REPEAT_BITS = [
  /(?:^|\s)(?:every|each|كل|kol|koll)\s+(?:other\s+|\d{1,3}\s+|[^\s]+\s+)?(?:days?|weeks?|months?|years?|hours?|يوم|ايام|يومين|اسبوع|اسبوعين|اسابيع|شهر|شهرين|شهور|اشهر|سنه|سنة|سنين|ساعه|ساعة|ساعات|ساعتين|yom|yomen|ayam|esbo3|esbo3en|shahr|shohor|sana|sa3a)(?=\s|$)/giu,
  /(?:^|\s)(?:every|each|كل|kol|koll)(?=\s|$)/giu,
  /(?:^|\s)(?:on\s+)?(?:the\s+)?(?:first|second|third|last|اول|تاني|تالت|اخر|آخر)\s+[^\s]+\s+(?:of|في|من)\s+(?:the\s+|every\s+|كل\s+)?(?:month|الشهر|شهر)(?=\s|$)/giu,
  /(?:^|\s)(?:on\s+the|on|the|يوم|yom)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+(?:of|من|في)\s+(?:every\s+|the\s+|كل\s+)?(?:month|شهر|الشهر))?(?=\s|$)/giu,
  /(?:^|\s)(?:until|till|لحد|لغاية|لغايه|le7ad|lehad)\s+(?:اخر|آخر|end of)?\s*[^\s]+(?:\s+[^\s]+)?(?=\s|$)/giu,
  /(?:^|\s)(?:for|لمدة|لمده|le modet)\s+\d*\s*[^\s]+(?=\s|$)/giu,
  /(?:^|\s)(?:at|الساعة|الساعه|el sa3a)\s+\d{1,2}(?::\d\d)?\s*(?:am|pm|ص|م|الصبح|بالليل)?(?=\s|$)/giu,
  /(?:^|\s)(?:on\s+)?(?:\d{1,2}\s+)?(?:jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|aug(?:ust)?|sept(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?=\s|$)/giu,
  /(?:^|\s)\d{1,2}\/\d{1,2}(?=\s|$)/g,
  /(?:^|\s)(?:monthly|weekly|daily|yearly|يوميا|شهريا)(?=\s|$)/giu,
];
/** A short title from the message: the remind words and the repeat words dropped. */
function titleOf(text: string): string {
  let t = ` ${text.replace(/[،,.!?؟]/g, " ")} `.replace(/(?:يا\s*زكي|zaki|please|pls|can you|could you|عايز(?:ه|اك)?\s+تفكرني)/gi, " ");
  for (const re of REPEAT_BITS) t = t.replace(re, " ");
  // Week day names left over after "every" went ("every Monday and Thursday").
  t = t.replace(/(?:^|\s)(?:و|and|w)?(?:ال)?(?:حد|احد|اتنين|تلات|اربع|خميس|جمعه|جمعة|سبت|sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?)(?=\s|$)/giu, " ");
  t = t.replace(/(?:^|\s)(?:remind me(?: to)?|remind|فكرني|فكريني|فكرنى|نبهني|fakarny|fakkarny|fakarni|to|me|and|و)(?=\s|$)/giu, " ");
  return t.replace(/\s+/g, " ").trim().slice(0, 80);
}

/** All of it, in order. Never on a crisis turn or a forwarded message (the caller checks). */
export function flexActions<A extends Actions>(actions: A, input: FlexInput): A {
  const turns = rotation(actions, input);
  if (turns) return turns as A;
  const tpl = template(actions, input);
  if (tpl) return tpl as A;
  const shown = view(actions, input);
  if (shown) return shown as A;
  return withDetails(moneyAndRepeat(actions, input), input) as A;
}

// ---------- step 3: templates and views ----------

const KEEP_OTHER = (a: AppAction) => !["assign_task", "list_add", "ask_circle", "create_tracker", "log_money", "daftar_add", "create_section"].includes(a.kind);

/** "اعمل قالب لشنطة المدرسة: كراسات، أقلام" saves; "استخدم قالب شنطة المدرسة بكرة 7" makes its things as tasks. */
function template(a: Actions, input: FlexInput): Actions | null {
  const save = parseTemplateSave(input.text);
  if (save) {
    return { ...a, ask: null, create_items: [], update_items: [], app_actions: [...(a.app_actions ?? []).filter(KEEP_OTHER), { kind: "save_template", name: save.name.slice(0, 60), things: save.items.map((i) => i.slice(0, 80)).slice(0, 30) }] };
  }
  const noAl = (n: string) => n.replace(/(^|\s)ال(?=[؀-ۿ]{3,})/g, "$1");
  const use = parseTemplateUse(input.text, input.templates ?? [], (t, n) => mentions(t, n) || mentions(t, noAl(n)));
  if (!use) return null;
  const w0 = parseWhen(fold(input.text), { local: input.nowLocal });
  // A checklist is got ready ahead: a bare 1–7 ("بكرة 7") is the morning one, unlike a reminder's.
  const w = { ...w0, clocks: w0.clocks.map((c) => (c.explicit !== true && c.h >= 13 && c.h <= 19 ? { ...c, h: c.h - 12 } : c)) };
  const at = resolveTimes(w, { local: input.nowLocal })[0] ?? (w.date ? `${w.date}T09:00` : null);
  const exact = Boolean(resolveTimes(w, { local: input.nowLocal })[0]);
  const items: CreateItemAction[] = use.template.items.slice(0, 20).map((title, n) => ({
    type: "task",
    title: title.slice(0, 120),
    ...(at ? { due_at_local: at } : {}),
    // One reminder for the whole checklist, on its first thing, only when a time was said.
    ...(n === 0 && exact && at ? { remind_at_local: at } : {}),
  }));
  return { ...a, ask: null, create_items: items, update_items: [], app_actions: [...(a.app_actions ?? []).filter(KEEP_OTHER), { kind: "use_template", name: use.template.name.slice(0, 60) }] };
}

/** "وريني مصاريف الأكل الشهر ده", "pin what Ahmed owes me": a view, answered by code; nothing is saved. */
function view(a: Actions, input: FlexInput): Actions | null {
  const found = parseView(input.text);
  if (!found) return null;
  return { ...a, ask: null, create_items: [], update_items: [], app_actions: [...(a.app_actions ?? []).filter((x) => x.kind === "open_screen" ? false : KEEP_OTHER(x)), { kind: found.pin ? "pin_view" : "show_view", view: found.view }] };
}

// ---------- step 2: rotating chores and details ----------

/** "الغسيل بالدور بين سارة وعمر كل يوم": one rotate_chore action instead of the reminders the turn made. */
function rotation(a: Actions, input: FlexInput): Actions | null {
  const found = parseRotation(input.text, input.workdays);
  if (!found) return null;
  const today = input.nowLocal.slice(0, 10);
  const time = repeatClock(input.text);
  const rule = ruleFrom({ ...found.spec, times: found.spec.times.length ? found.spec.times : [time ?? (/(?:بالليل|night|evening|العشا|el leil)/.test(fold(input.text)) ? "20:00" : "09:00")] }, `${today}T${time ?? "09:00"}`, today);
  const kept = a.create_items.filter((i) => i.type === "debt" || i.type === "note");
  return {
    ...a,
    ask: null,
    create_items: kept.filter((i) => i.type === "debt"),
    update_items: [],
    app_actions: [
      ...(a.app_actions ?? []).filter((x) => !["assign_task", "list_add", "ask_circle", "create_tracker"].includes(x.kind)),
      { kind: "rotate_chore", title: found.title || (input.lang === "en" ? "Chore" : "المهمة"), people: found.people, repeat_rule: rule },
    ],
  };
}

const ADD_TO = /^(?:ضيف|ضيفي|زود|اكتب|سجل|حط|add|put|dif|zawed|ekteb)(?:\s+(?:ملاحظه|ملاحظة|a note|note|تفاصيل|details?))?\s+(?:علي|على|ع|لـ|ل|في|عند|to|on|in|for|3ala|le|l)\s*/;

/** Details ("رقم الحجز: 4521", a link, an address) on what the turn made, or on a plan already there. */
function withDetails(a: Actions, input: FlexInput): Actions {
  const f = fold(input.text).trim();
  // "ضيف على دكتور السنان: …", "add to the meeting with Hany: …", "for the meeting with Hany, room: B12".
  const adding = ADD_TO.test(f) || /^for the\s/.test(f);
  if (adding) {
    // The plan it names: its whole title, else most of its words in any script ("dentist el sennan").
    const head = input.text.split(/[:：]/)[0]!;
    const target = input.openItems
      .filter((o) => o.type !== "debt")
      .map((o) => {
        const whole = fold(input.text).includes(fold(o.title)) || mentions(head, o.title);
        const words = o.title.split(/\s+/).filter((w) => fold(w).replace(/^ال/, "").length >= 3);
        const hits = words.filter((w) => mentions(head, w.replace(/^ال/, ""))).length;
        return { o, score: whole ? 100 + o.title.length : hits };
      })
      .filter((x) => x.score > 0)
      .sort((x, y) => y.score - x.score)[0];
    if (target) {
      const ft = fold(input.text);
      const at = ft.indexOf(fold(target.o.title));
      let rest = at >= 0 ? input.text.slice(at + target.o.title.length) : input.text.replace(/^[^:،,]+/, "");
      rest = rest.replace(/^\s*[:：،,]\s*/, "").trim();
      let details = findDetails(rest, { all: true }).details;
      if (!details.length && rest) details = [{ key: "note", value: rest.replace(/^(?:note|ملاحظه|ملاحظة)\s*[:：]?\s*/i, "").slice(0, 200) }];
      if (details.length) {
        return {
          ...a,
          ask: null,
          create_items: a.create_items.filter((i) => i.type === "debt"),
          update_items: [...a.update_items.filter((u) => u.id !== target.o.id), { id: target.o.id, details }],
          app_actions: (a.app_actions ?? []).filter((x) => x.kind !== "list_add"),
        };
      }
    }
  }
  const made = a.create_items.findIndex((i) => i.type === "reminder" || i.type === "task");
  const idx = made >= 0 ? made : a.create_items.findIndex((i) => i.type !== "debt" && i.type !== "list_item");
  if (idx < 0) return a;
  const { details } = findDetails(input.text);
  if (!details.length) return a;
  const item = a.create_items[idx]!;
  // The plan's title loses the detail's words when the engine kept them ("الدكتور رقم الحجز 4521").
  let title = item.title;
  for (const d of details) title = title.replace(d.value, " ");
  title = title.replace(/\s*(?:،|,|:)?\s*(?:(?:ال)?رقم (?:ال)?\S+|رقمه|رقمها|code|el code|room|link|note)?\s*$/i, "").replace(/\s+/g, " ").trim() || item.title;
  const items = a.create_items.map((i, n) => (n === idx ? { ...i, title, details } : i));
  return { ...a, create_items: items };
}

function moneyAndRepeat(actions: Actions, input: FlexInput): Actions {
  let a: Actions = actions;
  const paidPart = payment(a, input);
  if (paidPart) return paidPart;
  const fromReminder = paidFromReminder(a, input);
  if (fromReminder) return fromReminder;
  const inst = instalments(a, input);
  if (inst) return inst;
  const spec = parseRepeat(input.text, input.workdays);
  if (!spec) return a;
  const asBill = bill(a, input, spec);
  if (asBill) return asBill;
  return withRule(a, input, spec);
}
