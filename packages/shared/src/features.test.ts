import { describe, expect, it } from "vitest";
import { featureOfEvent, featureOfScreen, featureShares, hiddenFeatures, MIN_WEEKLY_USERS_TO_HIDE, showsFeature, tooNewAt } from "./features";

describe("feature touch", () => {
  it("maps screens and events to features, and leaves the core loop out", () => {
    expect(featureOfScreen("/gameya/[id]")).toBe("gameya");
    expect(featureOfScreen("/circle/trackers?id=x")).toBe("trackers");
    expect(featureOfScreen("/circle/[id]")).toBeNull();
    expect(featureOfScreen("/money")).toBeNull();
    expect(featureOfScreen("/listing")).toBeNull();
    expect(featureOfEvent("app:split_created")).toBe("splits");
    expect(featureOfEvent("tracker_logged")).toBe("trackers");
    expect(featureOfEvent("app:screen")).toBeNull();
  });
  it("hides nothing on too little data", () => {
    expect(hiddenFeatures({ activeUsers: MIN_WEEKLY_USERS_TO_HIDE - 1, touched: {} })).toEqual([]);
  });
  it("hides what fewer than 5% touch, except features still in their first weeks", () => {
    const touched = { trackers: 40, gameya: 9, care: 10, lists: 3 };
    const h = hiddenFeatures({ activeUsers: 200, touched, tooNew: ["lists"] });
    expect(h).toContain("gameya");
    expect(h).not.toContain("care"); // exactly 5%
    expect(h).not.toContain("trackers");
    expect(h).not.toContain("lists");
    expect(featureShares({ activeUsers: 200, touched }).find((s) => s.feature === "trackers")?.share).toBe(0.2);
  });
  it("keeps a feature for whoever already uses it", () => {
    expect(showsFeature(["gameya"], "gameya")).toBe(false);
    expect(showsFeature(["gameya"], "gameya", true)).toBe(true);
    expect(showsFeature(undefined, "gameya")).toBe(true);
  });
  it("gives new features four weeks", () => {
    expect(tooNewAt(new Date("2026-12-01T00:00:00Z"))).toContain("gameya");
    expect(tooNewAt(new Date("2027-02-01T00:00:00Z"))).toEqual([]);
  });
});
