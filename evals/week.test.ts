/**
 * evals/week: the frozen 300-message holdout of a family's week (2026-11-29) and its dev set.
 * The holdout must never change: tuning happens on dev.jsonl. If this test fails because the
 * holdout changed, revert the change; a new holdout is a new file with a new hash.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EvalCase } from "./score";

const dir = join(import.meta.dirname, "week");
const HOLDOUT_SHA256 = "f4e01533521db2a28422b6d60d543a293771f37c9981e53b9dc940f799eab687";
const read = (f: string) => readFileSync(join(dir, f), "utf8");
const lines = (f: string) => read(f).split("\n").filter(Boolean).map((l) => JSON.parse(l));

describe("evals/week", () => {
  it("the holdout is frozen", () => {
    expect(createHash("sha256").update(read("holdout.jsonl")).digest("hex")).toBe(HOLDOUT_SHA256);
  });

  it("every case is valid, ids are unique, and dev shares no message with the holdout", () => {
    const hold = lines("holdout.jsonl");
    const dev = lines("dev.jsonl");
    expect(hold).toHaveLength(300);
    for (const c of [...hold, ...dev]) EvalCase.parse(c);
    expect(new Set(hold.map((c) => c.id)).size).toBe(hold.length);
    expect(new Set(dev.map((c) => c.id)).size).toBe(dev.length);
    const held = new Set(hold.map((c) => c.message));
    expect(dev.filter((c) => held.has(c.message))).toEqual([]);
  });
});
