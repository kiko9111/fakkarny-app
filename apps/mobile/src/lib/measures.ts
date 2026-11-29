import "./storage";
import { trackNew } from "./analytics";
import { refreshTimed } from "./signals";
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
    trackNew("session_start", { crashed_last: readCrashedLast(store) });
    const eu = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    if (eu) eu.setGlobalHandler(wrapHandler(store, eu.getGlobalHandler()));
  } catch {
    // Measuring must never stop the app from starting.
  }
}
