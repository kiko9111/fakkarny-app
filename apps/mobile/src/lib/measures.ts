import "./storage";
import { trackNew } from "./analytics";
import { refreshTimed } from "./signals";
import { runningUpdate } from "./updates";
import { readCrashedLast, wrapHandler, type FlagStore } from "./crash-watch-logic";

const store: FlagStore = {
  get: (k) => localStorage.getItem(k),
  set: (k, v) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)),
};

type ErrorUtilsLike = { getGlobalHandler(): (e: unknown, f?: boolean) => void; setGlobalHandler(h: (e: unknown, f?: boolean) => void): void };

/**
 * Launch measures for /admin. Call once at start, after Sentry: sends `session_start` {crashed_last},
 * watches for fatal errors, and times every all-tabs refresh (`refresh_done` {ms, ok}).
 */
export function startMeasures() {
  refreshTimed.subscribe(({ ms, ok }) => trackNew("refresh_done", { ms: Math.round(ms), ok }));
  try {
    let update = "unknown";
    try {
      // Which over-the-air update this phone runs (past failure: one never reached the Pixel).
      update = runningUpdate().id?.slice(0, 8) ?? "built-in";
    } catch {
      // No updates module (web, Expo Go without it): "unknown".
    }
    trackNew("session_start", { crashed_last: readCrashedLast(store), update });
    const eu = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    if (eu) eu.setGlobalHandler(wrapHandler(store, eu.getGlobalHandler()));
  } catch {
    // Measuring must never stop the app from starting.
  }
}
