import { describe, expect, it } from "vitest";
import { buildPeople, describePeople, personKey, runningTotal } from "./people";
import { templateReply, totalWords } from "../persona/phone-reply";

const now = new Date("2026-11-28T10:00:00Z");
const day = (d: number) => new Date(now.getTime() - d * 86_400_000);
const app = {
  circles: [{ id: "c1", name: "إخواتي", kind: "family", createdAt: now, members: [{ userId: "me", name: null }, { userId: "k", name: "خالد" }, { userId: "r", name: "رانيا" }] }],
  sections: [],
  trackers: [],
  numbers: {
    monthSpend: {},
    trackerStats: {},
    daftar: [{ id: "d1", creatorId: "me", otherName: "خالد", direction: "owed_to_me", amount: 1000, status: "confirmed", creator: { name: null } }],
    tasks: [{ id: "t1", assignerId: "me", assigneeId: "r", status: "pending", title: "دوا ماما", dueAt: null, assignee: { name: "رانيا" }, assigner: { name: null } }],
    splits: [],
  },
} as never;

describe("buildPeople", () => {
  const people = buildPeople({
    userId: "me",
    tz: "Africa/Cairo",
    now,
    openItems: [
      { type: "debt", status: "open", debtPerson: "خالد", debtAmount: 500 as never, debtDirection: "owed_to_me" },
      { type: "debt", status: "open", debtPerson: "رانيا", debtAmount: 2000 as never, debtDirection: "i_owe" },
    ],
    closedDebts: [
      { debtPerson: "خالد", createdAt: day(20), doneAt: day(10) },
      { debtPerson: "خالد", createdAt: day(40), doneAt: day(36) },
    ],
    app,
    memories: [{ subject: "خالد", content: "أخو المستخدم الكبير" }],
    recentText: "خالد خد مني ٥٠٠ تاني",
  });

  it("adds Daftar entries and debt notes into one total per person", () => {
    const k = people.find((p) => p.name === "خالد")!;
    expect(k).toMatchObject({ owesUser: 1500, userOwes: 0, paidBack: 2, avgDaysToPay: 7, circles: ["إخواتي"], mentioned: true });
    expect(k.memories).toEqual(["أخو المستخدم الكبير"]);
  });
  it("keeps open asks and the money the user owes", () => {
    const r = people.find((p) => p.name === "رانيا")!;
    expect(r.userOwes).toBe(2000);
    expect(r.askedOf).toEqual([{ title: "دوا ماما", status: "pending", due: null }]);
  });
  it("puts the person named in the chat first and describes them in one line", () => {
    expect(people[0]!.name).toBe("خالد");
    const lines = describePeople(people);
    expect(lines[1]).toContain("PEOPLE");
    expect(lines.find((l) => l.startsWith("- خالد"))).toContain("owes the user 1,500 in all");
    expect(lines.find((l) => l.startsWith("- رانيا"))).toContain("«دوا ماما» (no answer yet)");
  });
  it("gives the running total after a new debt, and none for someone new", () => {
    expect(runningTotal(people, "خالد", 500, "owed_to_me")).toBe(2000);
    expect(runningTotal(people, "رانيا", 500, "owed_to_me")).toBe(-1500);
    expect(runningTotal(people, "سارة", 300, "owed_to_me")).toBeNull();
  });
  it("the code's own reply says the total", () => {
    const u = { create_items: [{ type: "debt", title: "خالد عليه 500", debt: { person: "خالد", amount: 500, direction: "owed_to_me" } }], update_items: [], save_memories: [], app_actions: [], crisis: false, ask: null, script: "arabic", chat: false } as never;
    expect(templateReply(u, "2026-11-28T12:00", "arabic", {}, people)[0]).toContain("كده خالد عليه 2,000 في المجموع");
    expect(totalWords("Rania", -1500, false)).toBe("so you owe Rania 1,500 in all");
  });
});

describe("personKey", () => {
  it("folds Arabic letter forms", () => expect(personKey("أم علي ")).toBe(personKey("ام علي")));
});
