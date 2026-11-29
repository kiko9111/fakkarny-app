import { coachTip, skillsUsed, TIP_KINDS, type Tip, type TipKind, type UnderstandInput } from "@fakkarni/shared";

/**
 * "Say it stronger" tips under Zaki's reply (kareem, 2026-11-29). The tip itself comes from
 * packages/shared/src/coach.ts (pure, checked against the rule engine); this decides when the
 * phone shows one. A kind is shown at most SHOW_LIMIT times, and never again once the user's own
 * message has used it: then it is learned and the coach moves on to the next upgrade. Pure.
 */
export const SHOW_LIMIT = 3;
/** How much of the chat goes with the message (so an answer to Zaki's question gets no tip). */
const HISTORY = 6;

export interface CoachMemory {
  shown: Partial<Record<TipKind, number>>;
  known: TipKind[];
}

const isKind = (k: unknown): k is TipKind => (TIP_KINDS as readonly unknown[]).includes(k);

export function readMemory(raw: string | null): CoachMemory {
  try {
    const v = JSON.parse(raw ?? "") as Partial<CoachMemory>;
    const shown: CoachMemory["shown"] = {};
    for (const [k, n] of Object.entries(v.shown ?? {})) if (isKind(k) && typeof n === "number" && n > 0) shown[k] = Math.floor(n);
    return { shown, known: Array.isArray(v.known) ? [...new Set(v.known.filter(isKind))] : [] };
  } catch {
    return { shown: {}, known: [] };
  }
}

export function skipFor(m: CoachMemory): TipKind[] {
  return [...new Set([...m.known, ...TIP_KINDS.filter((k) => (m.shown[k] ?? 0) >= SHOW_LIMIT)])];
}

/** "YYYY-MM-DDTHH:mm" on the phone's own clock. */
export function localNow(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function historyOf(messages: readonly { role: string; text: string }[]): UnderstandInput["history"] {
  return messages.slice(-HISTORY).map((m) => ({ role: m.role === "user" ? "user" : "assistant", text: m.text }));
}

export interface CoachTurn {
  /** The tip to show once Zaki has answered, or null. */
  tip: Tip | null;
  memory: CoachMemory;
  /** Kinds a tip had taught that this message now uses (counted, never shown). */
  learned: TipKind[];
}

/**
 * Read the message the user is sending: what it already does is learned, and the tip (if the
 * coach is on) is the next upgrade not yet learned or shown enough.
 */
export function planTurn(input: UnderstandInput, memory: CoachMemory, on: boolean): CoachTurn {
  const used = skillsUsed(input);
  const learned = used.filter((k) => (memory.shown[k] ?? 0) > 0 && !memory.known.includes(k));
  const next: CoachMemory = { shown: { ...memory.shown }, known: [...new Set([...memory.known, ...used])] };
  const tip = on ? coachTip({ ...input, skip: skipFor(next) }) : null;
  if (tip) next.shown[tip.kind] = (next.shown[tip.kind] ?? 0) + 1;
  return { tip, memory: next, learned };
}
