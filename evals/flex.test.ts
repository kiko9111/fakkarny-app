import { describe, expect, it } from "vitest";
import { loadFlex, runFlex } from "./flex";

// Step 1 of "every feature fully flexible" (2026-11-28): repeat rules, part payback, instalments
// and recurring bills from one message. Measured 139/139 and 62/62 (the holdout was written before
// the code ran on it; first run 60/62). The floor is the project's 95% gate.
describe("flex eval sets (rule engine + flex step)", () => {
  // Step 2 (evals/flex2): details on any plan and rotating chores. 74/74; holdout 39/40 on its first run, then 40/40.
  // Step 3 (evals/flex3): views in words and templates. 51/52; holdout 23/25 on its first run, then 25/25.
  for (const [dir, set] of [["flex", "flex"], ["flex", "holdout"], ["flex2", "flex2"], ["flex2", "holdout"], ["flex3", "flex3"], ["flex3", "holdout"]] as const) {
    it(`${dir}/${set}: at least 95% fully right`, () => {
      const rows = runFlex(loadFlex(set, dir));
      const bad = rows.filter((r) => !r.ok).map((r) => `${r.c.id}: ${r.problems.join("; ")}`);
      expect(rows.filter((r) => r.ok).length / rows.length, bad.join("\n")).toBeGreaterThanOrEqual(0.95);
    });
  }
});
