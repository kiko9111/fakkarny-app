/**
 * Crash-free sessions for /admin (launch brief, 2026-11-29), pure so it is tested without a phone.
 * A fatal JavaScript error writes a flag before the app dies; the next start reports whether the
 * run before it ended that way, then clears the flag. Native crashes are not seen here.
 */
export interface FlagStore {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

export const CRASH_FLAG = "crash:fatal";

/** At start: did the last run die of a fatal error? Clears the flag for this run. */
export function readCrashedLast(store: FlagStore): boolean {
  const crashed = store.get(CRASH_FLAG) === "1";
  if (crashed) store.set(CRASH_FLAG, null);
  return crashed;
}

type Handler = (error: unknown, isFatal?: boolean) => void;

/** Wraps the global error handler: a fatal error sets the flag, then the old handler runs as before. */
export function wrapHandler(store: FlagStore, previous: Handler | undefined): Handler {
  return (error, isFatal) => {
    if (isFatal) {
      try {
        store.set(CRASH_FLAG, "1");
      } catch {
        // Storage failing must never hide the crash itself.
      }
    }
    previous?.(error, isFatal);
  };
}
