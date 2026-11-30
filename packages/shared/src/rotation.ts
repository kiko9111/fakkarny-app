import { z } from "zod";
import { fold } from "./understand/text";
import { parseRepeat, RepeatRule, type RepeatSpec } from "./repeat-rule";

/**
 * Chores that rotate between people (step 2 of "every feature fully flexible", 2026-11-28):
 * "الغسيل بالدور بين سارة وعمر كل يوم", "Ali and Mona take turns walking the dog every evening".
 * Read by code; each time the chore comes round, the person whose turn it is gets it as a task
 * (circle members) or the user is reminded whose turn it is (anyone else). Pure.
 */
export const MAX_ROTATION_PEOPLE = 12;

export interface FoundRotation {
  title: string;
  people: string[];
  spec: RepeatSpec;
}

const TURN = /(?:^|\s)(?:بالدور|علي الدور|ع الدور|بالتناوب|بالتبادل|كل واحد يوم|كل واحد مره|take turns|takes turns|taking turns|in turns|turns|rotate|rotates|rotating|rotation|bel dor|3ala el dor|3al dor|bel tanawob)(?=\s|[:،,.!?؟]|$)/;
/** "Whose turn is it?" and the like: a question, not a rotation to set up. */
const ASKS = /(?:^|\s)(?:مين عليه الدور|الدور علي مين|الدور على مين|whose turn|who's turn|el dor 3ala meen|el dor 3ala min)/;
const DAILY_WORDS = /(?:^|\s)(?:every (?:night|evening|morning)|each (?:night|evening|morning)|nightly|كل ليله|كل يوم)(?=\s|[،,.]|$)/;
const BETWEEN = /(?:^|\s)(?:بين|بيني وبين|بينا|between|ben|bein|benna)\s+/;
const SPLIT = /\s*(?:[،,&+]|\s(?:و|and|w|or)\s|\sو(?=[؀-ۿ]))\s*/;
/** Words that end a list of names. */
const STOP = /^(?:كل|every|each|kol|koll|weekly|monthly|daily|nightly|يوميا|اسبوعيا|شهريا|بعد|قبل|after|before|on|يوم|turns?|take|takes|rotate|بالدور|بالتناوب)$/;
const GROUP = /^(?:البنات|الولاد|العيال|التوأم|التوام|الاتنين|التلاته|التلاتة|الاخوات|the kids|the girls|the boys|the twins|the three|both)$/;
const TITLED = /^(?:أستاذ|استاذ|دكتور|طنط|عمو|ابله|شقه|شقة|apt|flat|mr|mrs|ms|dr|uncle|aunt)$/i;

function names(list: string): string[] {
  const out: string[] = [];
  for (const raw of list.replace(/^[:\s]+/, "").split(SPLIT)) {
    const words = raw.replace(/[?؟!.]+$/, "").trim().split(/\s+/).filter(Boolean);
    let w = words;
    while (w.length && GROUP.test(fold(w[0]!))) w = w.slice(1);
    if (w.length && /^(?:my|ال?)$/i.test(w[0]!) && w.length > 1) w = w.slice(1);
    if (!w.length) continue;
    if (STOP.test(fold(w[0]!))) break;
    const two = w.length > 1 && (TITLED.test(w[0]!) || /^\d+$/.test(w[1]!));
    const name = (two ? w.slice(0, 2) : w.slice(0, 1)).join(" ");
    if (/^(?:me|انا|أنا|ana|i)$/i.test(name)) out.push(/[a-z]/i.test(name) ? "me" : "أنا");
    else if (/^بيني$/.test(name)) out.push("أنا");
    else out.push(name);
    // Words after the name end the list ("مريم يغسلوا المواعين", "Ziad every day").
    if (w.length > (two ? 2 : 1)) break;
  }
  return [...new Set(out)].slice(0, MAX_ROTATION_PEOPLE);
}

const REPEAT_BITS = /(?:^|\s)(?:كل (?:يوم|يومين|اسبوع|أسبوع|شهر|ليله|\S+)(?:\s+(?:الصبح|بالليل|و\S+))*|every\s+(?:\d+\s+)?\S+(?:\s+(?:and|&)\s+\S+)*|each\s+\S+|weekly|monthly|daily|nightly|kol\s+(?:\d+\s+)?\S+|بعد الغدا|بعد العشا)(?=\s|[،,.]|$)/gi;
const FILLER = /(?:^|\s)(?:مين|who|whose|\?|؟|rotate|rotates|rotating|take turns|takes turns|taking turns|turns|بالدور|علي الدور|على الدور|بالتناوب|bel dor|3ala el dor|عند حد فينا|عند حد|between|بين)(?=\s|$)/gi;

function tidy(s: string): string {
  return s.replace(/كل واحد (?:يوم|مره)/g, " ").replace(REPEAT_BITS, " ").replace(FILLER, " ").replace(/[?؟:،,.]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The rotation one message sets up, or null. Needs a turn word, two people or more and a repeat. */
export function parseRotation(text: string, workdays?: number[]): FoundRotation | null {
  const f = fold(text);
  const turn = f.match(TURN);
  if (!turn) return null;
  // "كل واحد يوم" is "each one a day": daily, whatever parseRepeat makes of it.
  let spec = /كل واحد (?:يوم|مره)/.test(f) ? null : parseRepeat(text, workdays);
  if (!spec && /كل واحد يوم/.test(f)) spec = { freq: "day", every: 1, days: [], month_day: null, nth: null, month: null, until: null, for_days: null, count: null, skip: [], times: [] };
  if (!spec && DAILY_WORDS.test(f)) spec = { freq: "day", every: 1, days: [], month_day: null, nth: null, month: null, until: null, for_days: null, count: null, skip: [], times: [] };
  // No repeat said ("المواعين بالدور بين سليم وليلى"): everyday chores go daily, anything else weekly.
  if (!spec && BETWEEN.test(text)) spec = { freq: /مواعين|اطباق|سفره|زباله|زبالة|mawa3een|zebala|dishes|trash|garbage|bins?/.test(f) ? "day" : "week", every: 1, days: [], month_day: null, nth: null, month: null, until: null, for_days: null, count: null, skip: [], times: [] };
  if (!spec || spec.freq === "hour") return null;

  // Where the names are: after "between" / "بين", after the turn word's colon, or before the turn word.
  let people: string[] = [];
  let title = "";
  const t = text;
  // Where the turn word ends.
  const turnAt = (turn.index ?? 0) + turn[0].length;
  const between = t.slice(turnAt).match(BETWEEN) ?? t.match(BETWEEN);
  const colonAfterTurn = t.slice(turnAt).match(/^[^:]{0,25}:\s*(.+)$/);
  if (between) {
    const at = t.indexOf(between[0], between === t.slice(turnAt).match(BETWEEN) ? turnAt : 0);
    let list = t.slice(at + between[0].length);
    if (/^بيني(?:\s|$)/.test(between[0].trim())) list = `أنا و ${list}`;
    // "بين البنات: نور وسلمى": the names come after the colon.
    const colon = list.match(/^[^:،,]{0,20}:\s*(.+)$/);
    people = names(colon ? colon[1]! : list);
    title = tidy(t.slice(0, Math.min(at, turnAt > at ? at : turnAt)));
    if (!title) title = tidy(t.slice(0, at).replace(t.slice(turnAt - turn[0].trim().length, turnAt), " "));
  } else if (colonAfterTurn) {
    people = names(colonAfterTurn[1]!);
    title = tidy(t.slice(0, turnAt));
    // "كل واحد يوم: سارة، عمر، مريم يغسلوا المواعين": the chore comes after the names.
    if (!title) {
      const last = people[people.length - 1];
      const after = last ? colonAfterTurn[1]!.slice(colonAfterTurn[1]!.lastIndexOf(last) + last.length) : "";
      title = tidy(after);
    }
  } else {
    // "Ali and Mona take turns walking the dog", "taking the bins out, Noah and Ella, turns, every tuesday".
    const before = t.slice(0, turnAt - turn[0].trim().length);
    const segs = before.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
    const who = segs.pop() ?? "";
    people = names(who);
    const afterTurn = tidy(t.slice(turnAt));
    title = afterTurn || tidy(segs.join(" "));
  }
  if (people.length < 2) return null;
  // "me and my sister": "sister" stays a name.
  title = title.replace(/^(?:ال)?(?:مين )?/, (m) => m).trim();
  return { title: title.slice(0, 60), people, spec };
}

/** Whose turn it is at occurrence `n` (0 = the first). */
export const turnOf = <T>(people: readonly T[], n: number): T | undefined => people[((n % people.length) + people.length) % people.length];

export const Rotation = z.object({
  id: z.string(),
  circle_id: z.string().nullable(),
  title: z.string(),
  people: z.array(z.object({ name: z.string(), user_id: z.string().nullable().default(null) })),
  turn: z.number().int().nonnegative(),
  next_at: z.string().nullable(),
  repeat_rule: RepeatRule.nullable().catch(null).default(null),
  active: z.boolean(),
  /** The caller set it up (stop and skip are theirs). */
  mine: z.boolean().default(false),
});
export type Rotation = z.infer<typeof Rotation>;

export const ASK_TURN = ASKS;
