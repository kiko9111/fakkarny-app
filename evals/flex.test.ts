import { describe, expect, it } from "vitest";
import { loadFlex, runFlex } from "./flex";

// Step 1 of "every feature fully flexible" (2026-11-28): repeat rules, part payback, instalments
// and recurring bills from one message. Measured 139/139 and 62/62 (the holdout was written before
// the code ran on it; first run 60/62). The floor is the project's 95% gate.
describe("flex eval sets (rule engine + flex step)", () => {
  for (const set of ["flex", "holdout"]) {
    it(`${set}: at least 95% fully right`, () => {
      const rows = runFlex(loadFlex(set));
      const bad = rows.filter((r) => !r.ok).map((r) => `${r.c.id}: ${r.problems.join("; ")}`);
      expect(rows.filter((r) => r.ok).length / rows.length, bad.join("\n")).toBeGreaterThanOrEqual(0.95);
    });
  }
});
