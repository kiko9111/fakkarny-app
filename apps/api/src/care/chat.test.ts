import { describe, expect, it } from "vitest";
import { doseToMark, matchDoseTaken } from "./chat";

const meds = [
  { id: "a", name: "أملور", personName: "بابا" },
  { id: "b", name: "جلوكوفاج", personName: "ماما" },
];

describe("a dose marked from the chat", () => {
  it("finds the medicine by its name or by who takes it", () => {
    expect(matchDoseTaken("بابا خد الأملور", meds)?.id).toBe("a");
    expect(matchDoseTaken("baba 5ad dawa el sob7", meds)?.id).toBe("a");
    expect(matchDoseTaken("mom took her pill", meds)?.id).toBe("b");
    expect(matchDoseTaken("dad took his pill", [meds[0]!])?.id).toBe("a");
    expect(matchDoseTaken("baba 5ad el amlor", meds)?.id).toBe("a");
    expect(matchDoseTaken("اديت بابا الحباية", meds)?.id).toBe("a");
    expect(matchDoseTaken("I gave dad his medicine", meds)?.id).toBe("a");
    expect(matchDoseTaken("baba 5ad el 3arabeya", meds)).toBeNull();
    expect(matchDoseTaken("اديت بابا الفلوس", meds)).toBeNull();
  });
  it("leaves questions, plans, debts and other things alone", () => {
    expect(matchDoseTaken("بابا خد الدوا؟", meds)).toBeNull();
    expect(matchDoseTaken("بابا مخدش الدوا", meds)).toBeNull();
    expect(matchDoseTaken("كريم خد ٥٠٠", meds)).toBeNull();
    expect(matchDoseTaken("I had lunch", meds)).toBeNull();
    expect(matchDoseTaken("فكرني بابا ياخد الدوا", meds)).toBeNull();
    expect(matchDoseTaken("بابا خد الدوا", [])).toBeNull();
  });
  it("marks the latest dose whose time came, else the next within an hour", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
    expect(doseToMark([{ dueAt: at(-13), marked: false }, { dueAt: at(-1), marked: false }], now)).toEqual(at(-1));
    expect(doseToMark([{ dueAt: at(-1), marked: true }, { dueAt: at(0.5), marked: false }], now)).toEqual(at(0.5));
    expect(doseToMark([{ dueAt: at(-1), marked: true }, { dueAt: at(5), marked: false }], now)).toBeNull();
  });
});
