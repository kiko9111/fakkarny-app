import { describe, expect, it } from "vitest";
import { historyOf, localNow, planTurn, readMemory, SHOW_LIMIT, skipFor } from "./coach";

const now = "2026-11-29T20:00";
const fresh = readMemory(null);

describe("the chat's prompt coach", () => {
  it("shows a tip and counts it", () => {
    const turn = planTurn({ text: "فكرني أكلم ماما", nowLocal: now }, fresh, true);
    expect(turn.tip?.kind).toBe("repeat");
    expect(turn.memory.shown.repeat).toBe(1);
  });
  it("stops a kind after it was shown enough, then offers the next upgrade", () => {
    let m = fresh;
    for (let i = 0; i < SHOW_LIMIT; i++) m = planTurn({ text: "فكرني أكلم ماما", nowLocal: now }, m, true).memory;
    expect(planTurn({ text: "فكرني أكلم ماما", nowLocal: now }, m, true).tip?.kind).toBe("time");
  });
  it("learns what the user's own message did, and counts it only after a tip taught it", () => {
    const shown = planTurn({ text: "فكرني أكلم ماما", nowLocal: now }, fresh, true).memory;
    const turn = planTurn({ text: "فكرني أكلم بابا كل جمعة الساعة 8 بالليل", nowLocal: now }, shown, true);
    expect(turn.learned).toEqual(["repeat"]);
    expect(turn.memory.known).toContain("repeat");
    expect(planTurn({ text: "فكرني أكلم ماما كل جمعة الساعة 8 بالليل", nowLocal: now }, fresh, true).learned).toEqual([]);
    expect(skipFor(turn.memory)).toContain("repeat");
  });
  it("is quiet when turned off, but still learns", () => {
    const turn = planTurn({ text: "فكرني أكلم ماما", nowLocal: now }, fresh, false);
    expect(turn.tip).toBeNull();
    expect(turn.memory.shown).toEqual({});
  });
  it("reads a saved memory safely", () => {
    expect(readMemory("{bad")).toEqual({ shown: {}, known: [] });
    expect(readMemory(JSON.stringify({ shown: { time: 2, nope: 4 }, known: ["place", "x"] }))).toEqual({ shown: { time: 2 }, known: ["place"] });
  });
  it("hands the model's side of the chat over as the assistant", () => {
    expect(historyOf([{ role: "friend", text: "إمتى؟" }])).toEqual([{ role: "assistant", text: "إمتى؟" }]);
    expect(localNow(new Date(2026, 0, 5, 7, 3))).toBe("2026-01-05T07:03");
  });
});
