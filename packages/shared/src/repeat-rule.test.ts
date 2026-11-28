import { describe, expect, it } from "vitest";
import { describeRule, isPlainInterval, localOf, parseRepeat, readRule, ruleFrom, ruleOccurrences, zonedInstant, type RepeatSpec } from "./repeat-rule";

const TZ = "Africa/Cairo";
const TODAY = "2026-11-19"; // a Thursday
const local = (dates: Date[]) => dates.map((d) => { const p = localOf(d, TZ); return `${p.day} ${p.time}`; });
const rule = (text: string, first = `${TODAY}T09:00`) => {
  const spec = parseRepeat(text);
  if (!spec) throw new Error(`no repeat in: ${text}`);
  return ruleFrom(spec, first, TODAY);
};
const next = (text: string, n = 4, first?: string) => local(ruleOccurrences(rule(text, first), TZ, zonedInstant(TODAY, "08:00", TZ), n));

describe("zonedInstant", () => {
  it("round-trips through the zone, also across Cairo's summer time", () => {
    for (const [day, t] of [["2026-11-19", "09:00"], ["2026-07-01", "23:30"], ["2026-04-23", "23:30"]]) {
      expect(localOf(zonedInstant(day!, t!, TZ), TZ)).toEqual({ day, time: t });
    }
  });
});

describe("parseRepeat + ruleOccurrences", () => {
  it("chosen weekdays, in Arabic, Franco and English", () => {
    expect(next("فكرني بالجيم كل حد وتلات الساعة 8", 3, `${TODAY}T20:00`)).toEqual(["2026-11-22 20:00", "2026-11-24 20:00", "2026-11-29 20:00"]);
    expect(next("fakarny kol etnen w 5amis", 3)).toEqual(["2026-11-19 09:00", "2026-11-23 09:00", "2026-11-26 09:00"]);
    expect(next("remind me every Monday and Thursday", 2)).toEqual(["2026-11-19 09:00", "2026-11-23 09:00"]);
  });

  it("a day of the month, the last day, the nth weekday", () => {
    expect(next("فكرني بالإيجار يوم 1 كل شهر", 3)).toEqual(["2026-12-01 09:00", "2027-01-01 09:00", "2027-02-01 09:00"]);
    expect(next("pay the rent on the 31st of every month", 3)).toEqual(["2026-11-30 09:00", "2026-12-31 09:00", "2027-01-31 09:00"]);
    expect(next("آخر يوم في الشهر ابعت التقرير كل شهر", 2)).toEqual(["2026-11-30 09:00", "2026-12-31 09:00"]);
    expect(next("أول جمعة في الشهر نروح لتيتا كل شهر", 2)).toEqual(["2026-12-04 09:00", "2027-01-01 09:00"]);
    expect(next("every last thursday of the month", 2)).toEqual(["2026-11-26 09:00", "2026-12-31 09:00"]);
  });

  it("every N days / weeks, yearly dates", () => {
    expect(next("اسقي الزرع كل يومين", 3)).toEqual(["2026-11-19 09:00", "2026-11-21 09:00", "2026-11-23 09:00"]);
    expect(next("every other week", 2)).toEqual(["2026-11-19 09:00", "2026-12-03 09:00"]);
    expect(next("عيد ميلاد ماما كل سنة يوم 5 مارس", 2)).toEqual(["2027-03-05 09:00", "2028-03-05 09:00"]);
    expect(next("kol sana 12/3", 1)).toEqual(["2027-03-12 09:00"]);
  });

  it("working days and skipped days", () => {
    expect(next("صحيني أيام الشغل 7", 5, `${TODAY}T07:00`)).toEqual(["2026-11-22 07:00", "2026-11-23 07:00", "2026-11-24 07:00", "2026-11-25 07:00", "2026-11-26 07:00"]);
    expect(next("كل يوم ما عدا الجمعة", 3, "2026-11-20T09:00")).toEqual(["2026-11-21 09:00", "2026-11-22 09:00", "2026-11-23 09:00"]);
    expect(next("every day except friday and saturday", 3, `${TODAY}T09:00`)).toEqual(["2026-11-19 09:00", "2026-11-22 09:00", "2026-11-23 09:00"]);
  });

  it("ends: a span, a count, an end date", () => {
    expect(next("كل يوم لمدة 3 أيام", 10)).toEqual(["2026-11-19 09:00", "2026-11-20 09:00", "2026-11-21 09:00"]);
    expect(next("every day 2 times", 10)).toEqual(["2026-11-19 09:00", "2026-11-20 09:00"]);
    expect(next("كل يوم لحد آخر الشهر", 20).at(-1)).toBe("2026-11-30 09:00");
    expect(next("every monday until 7 dec", 10)).toEqual(["2026-11-23 09:00", "2026-11-30 09:00", "2026-12-07 09:00"]);
  });

  it("every N hours for a while (medicine)", () => {
    expect(next("كل 8 ساعات لمدة يومين", 10, `${TODAY}T08:00`)).toEqual(["2026-11-19 16:00", "2026-11-20 00:00", "2026-11-20 08:00", "2026-11-20 16:00"]);
  });

  it("no repeat word, no rule", () => {
    for (const t of ["فكرني بكرة الساعة 5", "remind me on monday", "الجمعة الجاية عزومة", "sallaft a7mad 200"]) expect(parseRepeat(t)).toBeNull();
  });

  it("a count keeps counting from the start", () => {
    const r = rule("every day 3 times");
    const later = ruleOccurrences(r, TZ, zonedInstant("2026-11-20", "10:00", TZ), 10);
    expect(local(later)).toEqual(["2026-11-21 09:00"]);
  });
});

describe("plain intervals stay on the minutes path", () => {
  it("every hour / every day alone", () => {
    expect(isPlainInterval(parseRepeat("فكرني كل ساعة اشرب مية") as RepeatSpec)).toBe(true);
    expect(isPlainInterval(parseRepeat("every day at 9") as RepeatSpec)).toBe(true);
    expect(isPlainInterval(parseRepeat("every day except friday") as RepeatSpec)).toBe(false);
    expect(isPlainInterval(parseRepeat("every 2 days") as RepeatSpec)).toBe(false);
  });
});

describe("describeRule", () => {
  it("short words in both languages", () => {
    expect(describeRule(rule("every Sunday and Tuesday", `${TODAY}T20:00`), "en")).toBe("Every Sun and Tue, 8:00 PM");
    expect(describeRule(rule("يوم 1 كل شهر"), "ar")).toBe("كل شهر يوم 1، 9:00 ص");
    expect(describeRule(rule("كل يوم ما عدا الجمعة لحد آخر الشهر"), "en")).toBe("Every day, 9:00 AM, except Fri, until 30 Nov");
  });
});

describe("readRule", () => {
  it("drops what doesn't fit", () => {
    expect(readRule({ freq: "week" })).toBeNull();
    expect(readRule(null)).toBeNull();
    expect(readRule(rule("every monday"))?.freq).toBe("week");
  });
});
