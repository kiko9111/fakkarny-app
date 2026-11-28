import { describe, expect, it } from "vitest";
import { chaseLine, chaseSubjectOf, chaseWindow, planChase, whatsappRoute, type ChaseInput } from "./chase";

const D = 86400_000;
// Tuesday 2026-11-24 14:00 Cairo (UTC+2).
const NOW = new Date("2026-11-24T12:00:00Z");
const base = (over: Partial<ChaseInput> = {}): ChaseInput => ({
  now: NOW,
  timezone: "Africa/Cairo",
  wakeTime: "07:00",
  sleepTime: "23:00",
  lastUserMessageAt: null,
  daftar: [],
  tasks: [],
  history: [],
  ...over,
});
const ago = (days: number) => new Date(NOW.getTime() - days * D);

describe("chaseWindow", () => {
  it("is open in the afternoon", () => expect(chaseWindow(base())).toBe(true));
  it("is closed before 10:00 and from 21:00 local", () => {
    expect(chaseWindow(base({ now: new Date("2026-11-24T07:30:00Z") }))).toBe(false);
    expect(chaseWindow(base({ now: new Date("2026-11-24T19:10:00Z") }))).toBe(false);
  });
  it("is closed during Friday prayer", () => {
    expect(chaseWindow(base({ now: new Date("2026-11-27T10:00:00Z") }))).toBe(false);
    expect(chaseWindow(base({ now: new Date("2026-11-27T12:00:00Z") }))).toBe(true);
  });
  it("waits 30 minutes after the user's own message", () => {
    expect(chaseWindow(base({ lastUserMessageAt: new Date(NOW.getTime() - 10 * 60_000) }))).toBe(false);
    expect(chaseWindow(base({ lastUserMessageAt: new Date(NOW.getTime() - 40 * 60_000) }))).toBe(true);
  });
  it("sends at most one a local day", () => {
    expect(chaseWindow(base({ history: [{ subject: "daftar:x:p1", at: new Date("2026-11-24T08:00:00Z") }] }))).toBe(false);
    expect(chaseWindow(base({ history: [{ subject: "daftar:x:p1", at: new Date("2026-11-23T20:00:00Z") }] }))).toBe(true);
  });
  it("respects waking hours", () => expect(chaseWindow(base({ wakeTime: "15:00" }))).toBe(false));
});

const entry = (over: Partial<ChaseInput["daftar"][number]> = {}) => ({ id: "e1", otherName: "خالد", direction: "owed_to_me" as const, amount: 500, status: "pending" as const, createdAt: ago(1.2), respondedAt: null, ...over });

describe("planChase", () => {
  it("resends an unanswered Daftar link after a day", () => {
    expect(planChase(base({ daftar: [entry()] }))).toEqual({ subject: "daftar:e1:p1", kind: "resend_daftar", id: "e1" });
  });
  it("sends nothing before the first step is due", () => {
    expect(planChase(base({ daftar: [entry({ createdAt: ago(0.5) })] }))).toBeNull();
  });
  it("never sends the same step twice", () => {
    expect(planChase(base({ daftar: [entry()], history: [{ subject: "daftar:e1:p1", at: ago(0.2 + 1) }] }))).toBeNull();
  });
  it("skips a missed step instead of sending a pile late", () => {
    // Five days old, nothing sent: only the 3-day resend goes, never the 1-day one after it.
    const first = planChase(base({ daftar: [entry({ createdAt: ago(5) })] }));
    expect(first?.subject).toBe("daftar:e1:p2");
    expect(planChase(base({ daftar: [entry({ createdAt: ago(5) })], history: [{ subject: "daftar:e1:p2", at: ago(1) }] }))).toBeNull();
  });
  it("nudges a confirmed debt a week after it was confirmed", () => {
    const e = entry({ status: "confirmed", createdAt: ago(20), respondedAt: ago(8) });
    expect(planChase(base({ daftar: [e] }))).toMatchObject({ subject: "daftar:e1:c1", kind: "nudge_debt" });
  });
  it("reminds the user of what they owe", () => {
    const e = entry({ status: "confirmed", direction: "i_owe", createdAt: ago(10), respondedAt: ago(7.5) });
    expect(planChase(base({ daftar: [e] }))).toMatchObject({ subject: "daftar:e1:o1", kind: "pay_debt" });
  });
  it("nudges an accepted task the evening it was due, and not days later", () => {
    const t = { id: "t1", otherName: "ياسين", title: "يجيب العيش", status: "accepted" as const, dueAt: new Date(NOW.getTime() - 3 * 3600_000), createdAt: ago(2), respondedAt: ago(1.5) };
    expect(planChase(base({ tasks: [t] }))).toMatchObject({ subject: "linktask:t1:d1", kind: "nudge_task" });
    expect(planChase(base({ tasks: [{ ...t, dueAt: ago(3) }] }))).toBeNull();
  });
  it("puts a task due now ahead of money, and money ahead of a resend", () => {
    const t = { id: "t1", otherName: "ياسين", title: "يجيب العيش", status: "accepted" as const, dueAt: new Date(NOW.getTime() - 3 * 3600_000), createdAt: ago(2), respondedAt: ago(1.5) };
    const owed = entry({ id: "e2", status: "confirmed", createdAt: ago(20), respondedAt: ago(8) });
    expect(planChase(base({ tasks: [t], daftar: [entry(), owed] }))?.id).toBe("t1");
    expect(planChase(base({ daftar: [entry(), owed] }))?.id).toBe("e2");
  });
  it("sends nothing outside the window", () => {
    expect(planChase(base({ now: new Date("2026-11-24T06:00:00Z"), daftar: [entry({ createdAt: new Date("2026-11-23T00:00:00Z") })] }))).toBeNull();
  });
});

describe("wording", () => {
  it("names the person and the amount, in both languages", () => {
    expect(chaseLine("arabic", "resend_daftar", "خالد", { amount: 1500, step: "p1" })).toContain("1,500");
    expect(chaseLine("english", "nudge_debt", "Sherif", { amount: 400, step: "c1" })).toContain("Sherif");
  });
  it("opens WhatsApp with the text and reads the subject back", () => {
    expect(whatsappRoute("أهلاً يا خالد")).toBe(`https://wa.me/?text=${encodeURIComponent("أهلاً يا خالد")}`);
    expect(chaseSubjectOf("chase:daftar:e1:p1")).toBe("daftar:e1:p1");
    expect(chaseSubjectOf("status:item:x")).toBeNull();
  });
});
