import { describe, expect, it } from "vitest";
import { parseRotation } from "./rotation";

describe("parseRotation", () => {
  it("reads turns with a repeat", () => {
    expect(parseRotation("المواعين بالدور بين سليم وليلى كل يوم")).toMatchObject({ title: "المواعين", people: ["سليم", "ليلى"], spec: { freq: "day" } });
  });
  it("defaults the repeat when none is said: everyday chores daily, the rest weekly", () => {
    expect(parseRotation("المواعين بالدور بين سليم وليلى")?.spec.freq).toBe("day");
    expect(parseRotation("تنضيف الحمام بالدور بين تامر وسليم")?.spec.freq).toBe("week");
    expect(parseRotation("مين عليه الدور")).toBeNull();
  });
});
