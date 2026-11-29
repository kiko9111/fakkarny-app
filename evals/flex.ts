/**
 * Step 1 eval of "every feature fully flexible" (2026-11-28): repeat rules, part payback,
 * instalments, recurring bills from one message. Runs the rule engine (understand), then the
 * conversation's flex step (apps/api/src/pipeline/flex.ts), exactly as the server does.
 *   npx tsx flex.ts [--set flex|holdout] [--verbose]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { understand } from "@fakkarni/shared";
import { flexActions } from "../apps/api/src/pipeline/flex";
import { scoreFlex, type FlexCase } from "./flex-score";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

export function loadFlex(set: string, dir = "flex"): FlexCase[] {
  return readFileSync(join(here, dir, `${set}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as FlexCase);
}

export function runFlex(cases: FlexCase[]) {
  return cases.map((c) => {
    const u = understand({ text: c.message, nowLocal: c.now, openItems: (c.open_items ?? []).map((o) => ({ ...o, type: o.type as "debt" })) });
    const out = process.argv.includes("--no-flex") ? { create_items: u.create_items, update_items: u.update_items, app_actions: u.app_actions } : flexActions({ create_items: u.create_items, update_items: u.update_items, app_actions: u.app_actions }, { text: c.message, nowLocal: c.now, openItems: c.open_items ?? [], templates: c.templates });
    return { c, out, ...scoreFlex(c, { create_items: out.create_items, update_items: out.update_items, app_actions: out.app_actions ?? [] }) };
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = arg("--dir") ?? "flex";
  const set = arg("--set") ?? dir;
  const rows = runFlex(loadFlex(set, dir));
  const areas = new Map<string, { n: number; ok: number }>();
  for (const r of rows) {
    const a = areas.get(r.c.area) ?? { n: 0, ok: 0 };
    a.n++;
    if (r.ok) a.ok++;
    areas.set(r.c.area, a);
    if (!r.ok) console.log(`✗ [${r.c.area}] ${r.c.id}: ${r.problems.join("; ")}\n    ${r.c.message}${process.argv.includes("--verbose") ? `\n    ${JSON.stringify(r.out)}` : ""}`);
  }
  console.log("\nArea           right / cases");
  for (const [a, v] of [...areas].sort()) console.log(`${a.padEnd(15)}${String(v.ok).padStart(4)} / ${v.n}`);
  const ok = rows.filter((r) => r.ok).length;
  console.log(`\n[${dir}/${set}] Right: ${ok}/${rows.length} = ${((100 * ok) / rows.length).toFixed(1)}%`);
}
