import type { Tip, UnderstandInput } from "@fakkarni/shared";
import { trackNew } from "@/lib/analytics";
import { peekCircle, peekCircles, peekMoney } from "@/lib/api";
import { prefs } from "@/lib/prefs";
import { historyOf, localNow, planTurn, readMemory } from "./coach";

/** The "say it stronger" tips: on unless turned off in Me › Zaki and me. */
export const coachOn = () => prefs.get("coach_tips") !== "0";
export const setCoachOn = (on: boolean) => prefs.set("coach_tips", on ? null : "0");

/** What the user has in the app, from saved copies only (no request): names the rule engine knows. */
function appNow(): UnderstandInput["app"] {
  const circles = (peekCircles() ?? []).map((c) => ({
    name: c.name,
    kind: c.kind,
    members: (peekCircle(c.id)?.members ?? []).filter((m) => !m.is_me && m.name).map((m) => m.name!),
  }));
  const sections = (peekMoney()?.sections ?? []).map((s) => ({ name: s.name, kind: s.kind, circle: s.circle_name }));
  return { circles, sections };
}

/**
 * Read a message as it is sent: returns the tip to show once Zaki has answered (or null) and
 * keeps what the coach has taught. Never throws: a tip is never worth a failed send.
 */
export function coachMessage(text: string, earlier: readonly { role: string; text: string }[]): Tip | null {
  try {
    const turn = planTurn({ text, nowLocal: localNow(new Date()), history: historyOf(earlier), app: appNow() }, readMemory(prefs.get("coach")), coachOn());
    prefs.set("coach", JSON.stringify(turn.memory));
    for (const kind of turn.learned) trackNew("coach_learned", { kind });
    return turn.tip;
  } catch {
    return null;
  }
}
