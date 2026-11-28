import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { understand } from "../packages/shared/src/understand";
import { gotActs, scoreFamily, summarizeFamily } from "./family-score";
import { EvalCase } from "./score";
import { flexActions } from "../apps/api/src/pipeline/flex";

const load = (dir: string, file: string) =>
  readFileSync(join(__dirname, dir, file), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => EvalCase.parse(JSON.parse(l)));

const run = (cases: EvalCase[]) =>
  cases.map((c) => {
    const u = understand({ text: c.message, nowLocal: c.now, history: c.history, openItems: c.open_items, app: c.app });
    // As the server runs it: the rule engine, then the flex step (repeat rules, part payback, bills).
    const f = flexActions({ create_items: u.create_items, update_items: u.update_items, app_actions: u.app_actions, ask: u.ask }, { text: c.message, nowLocal: c.now, openItems: c.open_items });
    return scoreFamily(c, { reply: ["تمام."], create_items: f.create_items, update_items: f.update_items, app_actions: f.app_actions, ask: f.ask } as never);
  });

// The rule engine on the core loop (money and tasks between family members). The floors sit a
// little under the last measured scores (2026-11-28: 196/200 and 80/81) so a regression fails CI.
describe("core-loop eval set, rule engine", () => {
  it("family: at least 95% of the 200 fully right", () => {
    const s = summarizeFamily(run(load("family", "family.jsonl")));
    expect(s.all.n).toBe(200);
    expect(s.all.ok / s.all.n).toBeGreaterThanOrEqual(0.95);
  });
  it("family holdout: at least 95% fully right", () => {
    const s = summarizeFamily(run(load("family-holdout", "family-holdout.jsonl")));
    expect(s.all.ok / s.all.n).toBeGreaterThanOrEqual(0.95);
  });
});

describe("scoreFamily", () => {
  const c = EvalCase.parse({
    id: "t",
    message: "m",
    open_items: [{ id: "00000001-0000-4000-8000-000000000001", type: "debt", title: "x", debt_person: "خالد", debt_amount: 5, debt_direction: "owed_to_me" }],
    expect: { script: "arabic", items: [], acts: [{ act: "debt_owed_to_me", person_any: ["خالد"], amount: 500, due_date: "2026-11-20" }] },
  });
  it("scores each field on its own", () => {
    const s = scoreFamily(c, { reply: [], create_items: [{ type: "debt", title: "t", due_at_local: "2026-11-21T09:00", debt: { person: "خالد", amount: 500, direction: "owed_to_me" } }], update_items: [] });
    expect(s).toMatchObject({ action: true, amount: true, person: true, time: false, all: false });
  });
  it("counts a Daftar card and the debt item for the same debt once", () => {
    const acts = gotActs(c, { reply: [], create_items: [{ type: "debt", title: "t", debt: { person: "خالد", amount: 500, direction: "owed_to_me" } }], update_items: [], app_actions: [{ kind: "daftar_add", person: "خالد", amount: 500, direction: "owed_to_me" }] });
    expect(acts).toHaveLength(1);
  });
  it("reads a closed open debt as paid back", () => {
    expect(gotActs(c, { reply: [], create_items: [], update_items: [{ id: "00000001-0000-4000-8000-000000000001", status: "done" }] })[0]).toMatchObject({ act: "settle", person: "خالد" });
  });
});
