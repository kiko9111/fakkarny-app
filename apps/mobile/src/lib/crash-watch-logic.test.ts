import { describe, expect, it, vi } from "vitest";
import { CRASH_FLAG, readCrashedLast, wrapHandler, type FlagStore } from "./crash-watch-logic";

function memory(): FlagStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (k) => data.get(k) ?? null, set: (k, v) => (v === null ? data.delete(k) : data.set(k, v)) as unknown as void };
}

describe("crash watch", () => {
  it("reports a fatal error once, at the next start", () => {
    const store = memory();
    const old = vi.fn();
    const handler = wrapHandler(store, old);
    handler(new Error("x"), false);
    expect(store.data.has(CRASH_FLAG)).toBe(false);
    handler(new Error("boom"), true);
    expect(old).toHaveBeenCalledTimes(2);
    expect(readCrashedLast(store)).toBe(true);
    expect(readCrashedLast(store)).toBe(false);
  });

  it("still calls the old handler when storage fails", () => {
    const old = vi.fn();
    const broken: FlagStore = { get: () => null, set: () => { throw new Error("full"); } };
    wrapHandler(broken, old)(new Error("boom"), true);
    expect(old).toHaveBeenCalledOnce();
  });
});
