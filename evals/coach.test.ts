import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coachTip, understand } from "../packages/shared/src";

// Prompt coach (packages/shared/src/coach.ts): the tip kind each message should get, or none.
// coach-holdout.jsonl was written before the coach first ran on it (2026-11-29: 41/41 unseen).
const NOW = "2026-11-29T20:00";
const load = (file: string) =>
  readFileSync(join(__dirname, "coach", file), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as { id: string; text: string; app: never; expect: string | null });
const score = (file: string) => {
  const cases = load(file);
  const misses = cases.filter((c) => (coachTip({ text: c.text, nowLocal: NOW, app: c.app })?.kind ?? null) !== c.expect).map((c) => c.id);
  return { n: cases.length, ok: cases.length - misses.length, misses };
};

describe("prompt coach eval", () => {
  for (const file of ["coach.jsonl", "coach-holdout.jsonl"]) {
    it(`${file}: at least 95% right`, () => {
      const s = score(file);
      expect(s.ok / s.n, s.misses.join(", ")).toBeGreaterThanOrEqual(0.95);
    });
  }

  it("every tip on the family sets is a message Zaki then does in full", () => {
    let tips = 0;
    for (const dir of ["family/family.jsonl", "family-holdout/family-holdout.jsonl"]) {
      for (const l of readFileSync(join(__dirname, dir), "utf8").split("\n").filter((x) => x.trim())) {
        const c = JSON.parse(l) as { message: string; now?: string; app?: never };
        const tip = coachTip({ text: c.message, nowLocal: c.now ?? NOW, app: c.app });
        if (!tip) continue;
        tips++;
        const after = understand({ text: tip.better, nowLocal: c.now ?? NOW, app: c.app });
        expect(after.ask, tip.better).toBeNull();
        expect(after.create_items.length + after.app_actions.length, tip.better).toBeGreaterThan(0);
      }
    }
    expect(tips).toBeGreaterThan(20);
  });
});
