/**
 * Field-level scoring for the core-loop set (evals/family): money and tasks between family
 * members. For each message: did Zaki do the right KIND of thing (action), with the right
 * amount, the right person (or book / circle), and the right time? Fields count only where the
 * case says what they must be. Pure: run.ts feeds it the engine's or the model's output.
 */
import type { EvalCase, ExpectedAct } from "./score";

type Out = {
  reply: string[];
  create_items: { type: string; title: string; due_at_local?: string | null; remind_at_local?: string | null; debt?: { person: string; amount: number; direction: string } | null }[];
  update_items: { id: string; status?: string | null; due_at_local?: string | null }[];
  app_actions?: { kind: string; person?: string; amount?: number | null; section?: string; circle?: string; title?: string; people?: string[]; due_at_local?: string; remind_at_local?: string; direction?: string; ref?: string }[];
  ask?: string | null;
};

/** One thing the output did, in the set's terms. */
export interface GotAct {
  act: string;
  amount?: number | null;
  person?: string;
  people?: string[];
  what?: string;
  time?: string | null;
}

const lc = (s: string) => s.toLowerCase().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const anyIn = (hay: string, needles: string[]) => needles.some((n) => lc(hay).includes(lc(n)));
// The same name across scripts ("سلوى" ~ "Salwa"): consonants only, as the engine compares names.
const AR: Record<string, string> = { ب: "b", ت: "t", ث: "t", ج: "g", ح: "h", خ: "k", د: "d", ذ: "z", ر: "r", ز: "z", س: "s", ش: "s", ص: "s", ض: "d", ط: "t", ظ: "z", غ: "g", ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n" };
const sk = (s: string) => {
  const x = lc(s).replace(/\s+/g, "");
  const k = /[\u0600-\u06ff]/.test(x) ? [...x].map((ch, i) => (i === 0 && ch === "ه" ? "h" : AR[ch] ?? "")).join("") : x.replace(/kh|5/g, "k").replace(/sh/g, "s").replace(/7/g, "h").replace(/q/g, "k").replace(/j/g, "g").replace(/[^a-z]/g, "").replace(/(?!^)h/g, "").replace(/[aeiouyw]/g, "");
  return k.replace(/(.)\1+/g, "$1");
};
const sameName = (a: string, b: string) => anyIn(a, [b]) || anyIn(b, [a]) || (sk(a).length >= 2 && sk(a) === sk(b));

/** What an output did, as the set's acts (a Daftar card and a debt item for the same debt count once). */
export function gotActs(c: EvalCase, out: Out): GotAct[] {
  const acts: GotAct[] = [];
  for (const i of out.create_items) {
    if (i.type === "debt" && i.debt) acts.push({ act: i.debt.direction === "i_owe" ? "debt_i_owe" : "debt_owed_to_me", amount: i.debt.amount, person: i.debt.person, time: i.due_at_local ?? null });
    else if (i.type === "reminder" || i.type === "task") acts.push({ act: "remind", person: i.title, time: i.due_at_local ?? i.remind_at_local ?? null });
    else acts.push({ act: `other:${i.type}`, person: i.title });
  }
  for (const u of out.update_items) {
    const open = c.open_items.find((o) => o.id === u.id);
    if (open?.type === "debt" && (u.status === "done" || u.status === "cancelled")) acts.push({ act: u.status === "done" ? "settle" : "other:cancel", person: open.debt_person ?? open.title });
    else acts.push({ act: "other:update", person: open?.title });
  }
  for (const a of out.app_actions ?? []) {
    switch (a.kind) {
      case "daftar_add": {
        const act = a.direction === "i_owe" ? "debt_i_owe" : "debt_owed_to_me";
        const same = acts.find((x) => x.act === act && x.amount === a.amount && x.person && a.person && anyIn(x.person, [a.person]));
        if (!same) acts.push({ act, amount: a.amount, person: a.person });
        break;
      }
      case "daftar_settle":
        acts.push({ act: "settle", person: a.person ?? a.ref });
        break;
      case "daftar_remind":
      case "task_nudge":
        acts.push({ act: "nudge", person: a.person ?? a.ref });
        break;
      case "assign_task":
        acts.push({ act: "assign", person: a.person, what: a.title, time: a.due_at_local ?? a.remind_at_local ?? null });
        break;
      case "log_money":
        acts.push({ act: "money", amount: a.amount, person: a.section ?? "" });
        break;
      case "split_bill":
        acts.push({ act: "split", amount: a.amount, person: a.circle ?? "", people: a.people ?? [] });
        break;
      default:
        acts.push({ act: `other:${a.kind}` });
    }
  }
  return acts;
}

export interface FamilyScore {
  id: string;
  area: string;
  script: string;
  source: string;
  /** null = the case does not test this field. */
  action: boolean;
  amount: boolean | null;
  person: boolean | null;
  time: boolean | null;
  all: boolean;
  problems: string[];
  got: GotAct[];
  asked: string | null;
}

function timeOk(exp: ExpectedAct, t: string | null | undefined): boolean {
  if (exp.due) return t?.slice(0, 16) === exp.due;
  const days = Array.isArray(exp.due_date) ? exp.due_date : [exp.due_date!];
  return !!t && days.includes(t.slice(0, 10));
}

function personOk(exp: ExpectedAct, g: GotAct): boolean {
  if (exp.act === "split") {
    const circleOk = exp.person_any ? anyIn(g.person ?? "", exp.person_any) : false;
    const peopleOk = exp.people_all ? exp.people_all.every((n) => (g.people ?? []).some((p) => sameName(p, n))) : false;
    return circleOk || peopleOk;
  }
  return anyIn(`${g.person ?? ""}`, exp.person_any ?? []);
}

/** Score one output against a family case. */
export function scoreFamily(c: EvalCase, out: Out): FamilyScore {
  const exp = c.expect.acts ?? [];
  const got = gotActs(c, out);
  const problems: string[] = [];
  // The cloud model has no ask slot: a question with nothing done counts as asking.
  const asked = out.ask ?? (got.length === 0 && /[?؟]/.test(out.reply.join(" ")) && out.reply.join(" ").trim() !== "" ? "question" : null);
  let action = true;
  let amount: boolean | null = null;
  let person: boolean | null = null;
  let time: boolean | null = null;
  const and = (cur: boolean | null, v: boolean) => (cur === null ? v : cur && v);

  if (c.expect.ask) {
    const askOk = got.length === 0 && (asked === c.expect.ask || asked === "question");
    if (!askOk) {
      action = false;
      problems.push(got.length ? `acted instead of asking for ${c.expect.ask}: ${JSON.stringify(got)}` : `should ask for ${c.expect.ask}${asked ? `, asked for ${asked}` : ", asked nothing"}`);
    }
  } else {
    if (out.ask) problems.push(`asked for ${out.ask}`);
    const left = [...got];
    for (const e of exp) {
      const candidates = left.filter((g) => g.act === e.act);
      if (!candidates.length) {
        action = false;
        problems.push(`missing ${e.act}${e.person_any ? ` (${e.person_any[0]})` : ""}`);
        if (e.amount !== undefined) amount = and(amount, false);
        if (e.person_any || e.people_all) person = and(person, false);
        if (e.due || e.due_date) time = and(time, false);
        continue;
      }
      // The candidate with the most fields right.
      const fields = (g: GotAct) => ({
        amount: e.amount === undefined ? null : g.amount === e.amount,
        person: e.person_any || e.people_all ? personOk(e, g) : null,
        what: e.what_any ? anyIn(g.what ?? "", e.what_any) : null,
        time: e.due || e.due_date ? timeOk(e, g.time) : null,
      });
      const rank = (g: GotAct) => Object.values(fields(g)).filter((v) => v === true).length;
      const best = candidates.sort((a, b) => rank(b) - rank(a))[0]!;
      left.splice(left.indexOf(best), 1);
      const f = fields(best);
      if (f.amount !== null) {
        amount = and(amount, f.amount);
        if (!f.amount) problems.push(`${e.act}: amount ${best.amount} ≠ ${e.amount}`);
      }
      if (f.person !== null) {
        person = and(person, f.person);
        if (!f.person) problems.push(`${e.act}: person "${best.person ?? ""}${best.people?.length ? ` [${best.people.join(", ")}]` : ""}" ≠ ${(e.person_any ?? e.people_all ?? []).join("/")}`);
      }
      if (f.what === false) {
        action = false;
        problems.push(`${e.act}: task "${best.what}" ≠ ${e.what_any!.join("/")}`);
      }
      if (f.time !== null) {
        time = and(time, f.time);
        if (!f.time) problems.push(`${e.act}: time ${best.time ?? "none"} ≠ ${e.due ?? JSON.stringify(e.due_date)}`);
      }
    }
    if (left.length) {
      action = false;
      problems.push(`extra ${left.map((g) => `${g.act}${g.person ? ` (${g.person})` : ""}${g.amount ? ` ${g.amount}` : ""}`).join(", ")}`);
    }
    if (out.ask) action = false;
  }
  const all = action && amount !== false && person !== false && time !== false;
  return { id: c.id, area: c.area ?? "?", script: c.expect.script, source: c.source ?? "synthetic", action, amount, person, time, all, problems, got, asked };
}

/** Totals per field, per area and per script, for the report and the JSON. */
export function summarizeFamily(rows: FamilyScore[]) {
  const pct = (k: number, n: number) => (n ? Math.round((1000 * k) / n) / 10 : null);
  const field = (k: "action" | "amount" | "person" | "time" | "all") => {
    const xs = rows.filter((r) => r[k] !== null);
    const ok = xs.filter((r) => r[k] === true).length;
    return { ok, n: xs.length, pct: pct(ok, xs.length) };
  };
  const by = (key: "area" | "script" | "source") => {
    const m: Record<string, { ok: number; n: number; pct: number | null }> = {};
    for (const r of rows) {
      const v = (m[r[key]] ??= { ok: 0, n: 0, pct: null });
      v.n++;
      if (r.all) v.ok++;
    }
    for (const v of Object.values(m)) v.pct = pct(v.ok, v.n);
    return m;
  };
  return { all: field("all"), action: field("action"), amount: field("amount"), person: field("person"), time: field("time"), byArea: by("area"), byScript: by("script"), bySource: by("source") };
}

export function printFamily(label: string, rows: FamilyScore[], messages: Map<string, string>) {
  for (const r of rows.filter((r) => !r.all)) {
    console.log(`✗ [${r.area}] ${r.id}: ${r.problems.join("; ")}`);
    console.log(`    user: ${messages.get(r.id)}`);
  }
  const s = summarizeFamily(rows);
  const line = (name: string, f: { ok: number; n: number; pct: number | null }) => console.log(`  ${name.padEnd(10)}${String(f.ok).padStart(4)} / ${String(f.n).padEnd(4)} ${f.pct}%`);
  console.log(`\n[${label}] Core loop: money and tasks between family members`);
  line("all right", s.all);
  line("action", s.action);
  line("amount", s.amount);
  line("person", s.person);
  line("time", s.time);
  console.log("  by area:   " + Object.entries(s.byArea).map(([k, v]) => `${k} ${v.ok}/${v.n}`).join(", "));
  console.log("  by script: " + Object.entries(s.byScript).map(([k, v]) => `${k} ${v.ok}/${v.n}`).join(", "));
  console.log("  by source: " + Object.entries(s.bySource).map(([k, v]) => `${k} ${v.ok}/${v.n}`).join(", "));
  return s;
}
