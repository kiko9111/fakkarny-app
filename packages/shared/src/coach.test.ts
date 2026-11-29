import { describe, expect, it } from "vitest";
import { coachTip, skillsUsed } from "./coach";

const now = "2026-11-29T20:00";
const app = { circles: [{ name: "البيت", kind: "family", members: ["منى", "عمر"] }], sections: [{ name: "البقالة", kind: "expense" }] };
const tip = (text: string, extra = {}) => coachTip({ text, nowLocal: now, app, ...extra });

describe("coachTip", () => {
  it("turns a reminder with no time into one set once", () => {
    expect(tip("فكرني أكلم ماما")).toEqual({ kind: "repeat", better: "فكرني أكلم ماما كل جمعة الساعة 7 بالليل" });
    expect(tip("remind me to pay rent")?.better).toBe("remind me to pay rent on the 1st of every month at 10am");
    expect(tip("fakarny bel dawa")?.better).toBe("fakarny bel dawa kol yom el sa3a 9 el sob7");
  });
  it("offers a place for shopping and a time for the rest", () => {
    expect(tip("remind me to buy bread")?.kind).toBe("place");
    expect(tip("فكرني أبعت الإيميل")?.kind).toBe("time");
  });
  it("words the payback day by who pays", () => {
    expect(tip("خالد عليه 300")?.better).toBe("خالد عليه 300 ويرجعهم يوم الخميس");
    expect(tip("عليا 200 لمنى")?.better).toBe("عليا 200 لمنى هرجعهم يوم الخميس");
    expect(tip("خالد خد مني فلوس")?.better).toBe("خالد خد مني 500 لحد يوم الخميس");
  });
  it("names the section and the deadline", () => {
    expect(tip("دفعت 200")?.better).toBe("دفعت 200 على البقالة");
    expect(tip("قول لعمر يرتب أوضته")?.better).toBe("قول لعمر يرتب أوضته بكرة الساعة 6");
  });
  it("stays quiet when there is nothing to teach", () => {
    for (const text of ["ازيك يا زكي", "thanks", "فكرني أكلم ماما كل جمعة الساعة 7 بالليل", "عايزة أموت", "↪ فكرني أكلم ماما", "x".repeat(300)]) expect(tip(text), text).toBeNull();
    // A short answer to Zaki's own question.
    expect(tip("بكرة الساعة 5", { history: [{ role: "assistant", text: "تحب أفكرك إمتى؟" }] })).toBeNull();
  });
  it("never suggests a kind the user already knows, and moves on to the next upgrade", () => {
    expect(tip("فكرني أكلم ماما", { skip: ["repeat"] })?.kind).toBe("time");
    expect(tip("فكرني أكلم ماما", { skip: ["repeat", "time"] })).toBeNull();
  });
});

describe("skillsUsed", () => {
  it("reads what the message already does", () => {
    expect(skillsUsed({ text: "فكرني أكلم ماما كل جمعة الساعة 7 بالليل", nowLocal: now })).toEqual(["time", "repeat"]);
    expect(skillsUsed({ text: "سلفت خالد 500 ويرجعهم يوم الخميس", nowLocal: now })).toEqual(["payback"]);
  });
});
