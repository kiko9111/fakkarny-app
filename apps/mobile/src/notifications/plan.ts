/**
 * Which local notifications a reminder gets (PRD F5, FR-6). Pure, so it is unit-tested.
 *
 * - Indirect hint at remind time: the friend's question ("Heading out soon? Traffic to Dokki…").
 * - Clear backup ("Just so you don't miss it: dentist at 6") when the deadline is close:
 *   at the due time for important items, else 30 minutes before it.
 * - "Always direct" (settings) → only the clear version, at remind time.
 * Local notifications fire offline, which is why reminders live on the phone.
 */
import { nextOccurrences, ruleOccurrences, type RepeatRule } from "@fakkarni/shared";

export interface ReminderItem {
  id: string;
  title: string;
  nudge: string | null;
  status: string;
  due_at: string | null;
  remind_at: string | null;
  important: boolean;
  /** Ring like an alarm (own channel, sound, through Do Not Disturb where allowed). Only when the user asked. */
  alarm?: boolean;
  repeat_every_minutes?: number | null;
  /** How it repeats by the calendar ("every Sun and Tue at 8 PM", "day 1 of every month"). */
  repeat_rule?: RepeatRule | null;
  follow_up_at?: string | null;
}

export interface PlannedNotification {
  identifier: string;
  date: Date;
  body: string;
  kind: "hint" | "clear" | "repeat" | "followup";
  itemId: string;
  /** Show on the alarm channel. */
  alarm?: boolean;
  /** The plan's title, which the notification carries for Done / Later ("Done «title»"). */
  title?: string;
}

export const CLEAR_LEAD_MS = 30 * 60_000;

export function hintId(itemId: string) {
  return `item_${itemId}_hint`;
}
export function clearId(itemId: string) {
  return `item_${itemId}_clear`;
}
export function followupId(itemId: string) {
  return `item_${itemId}_followup`;
}
/** A repeating reminder gets one notification per upcoming occurrence. */
export const REPEAT_SLOTS = 16;
/**
 * One identifier per occurrence (its minute): when the window moves on, the occurrences already
 * scheduled keep theirs, so only the new ones are added, and passed ones fired and went by themselves.
 */
export function repeatId(itemId: string, at: Date) {
  return `item_${itemId}_r${Math.floor(at.getTime() / 60_000)}`;
}
/** Every identifier of an item's notifications starts with this. */
export function itemPrefix(itemId: string) {
  return `item_${itemId}_`;
}
/** The item an identifier of this app belongs to, or null for one that isn't an item's. */
export function itemIdOf(identifier: string): string | null {
  return /^item_(.+)_(?:hint|clear|followup|snooze|r\d+)$/.exec(identifier)?.[1] ?? null;
}
/** "Later" on a reminder: an hour on. Re-planning leaves it alone; closing the item clears it. */
export function snoozeId(itemId: string) {
  return `item_${itemId}_snooze`;
}
/** Identifiers older versions of the app used (repeats took slots 0–15), to clear what they left. */
export function legacyIds(itemId: string): string[] {
  return [hintId(itemId), clearId(itemId), followupId(itemId), ...Array.from({ length: REPEAT_SLOTS }, (_, n) => `item_${itemId}_r${n}`)];
}

export function planReminderNotifications(
  item: ReminderItem,
  opts: {
    now: Date;
    alwaysDirect: boolean;
    clearText: (title: string, due: Date) => string;
    /** "How did it go?" text for the follow-up notification; omit to plan none. */
    followupText?: (title: string) => string;
    /** Waking hours, for repeating reminders and follow-ups. Defaults to always awake. */
    awake?: (at: Date) => boolean;
    /** The phone's time zone, for repeat rules (local days and times). Defaults to the device's. */
    tz?: string;
  },
): PlannedNotification[] {
  if (item.status !== "open") return [];
  const due = item.due_at ? new Date(item.due_at) : null;
  const remind = item.remind_at ? new Date(item.remind_at) : due;
  if (!remind) return [];
  const awake = opts.awake ?? (() => true);

  // Repeating by the calendar: the rule's next times in the phone's zone, as the user set them
  // (not limited to waking hours: they chose the time).
  if (item.repeat_rule) {
    const tz = opts.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return ruleOccurrences(item.repeat_rule, tz, new Date(opts.now.getTime() - 1), REPEAT_SLOTS).filter((d) => d.getTime() > opts.now.getTime()).map((date) => ({
      identifier: repeatId(item.id, date),
      date,
      body: item.nudge ?? item.title,
      kind: "repeat" as const,
      itemId: item.id,
      title: item.title,
      ...(item.alarm ? { alarm: true } : {}),
    }));
  }

  // Repeating ("every hour"): the next occurrences from the same anchor the server uses, awake hours only.
  if (item.repeat_every_minutes) {
    const upcoming = remind.getTime() > opts.now.getTime() ? [remind] : [];
    const more = nextOccurrences(remind, item.repeat_every_minutes, new Date(Math.max(opts.now.getTime(), remind.getTime())), REPEAT_SLOTS, awake);
    return [...upcoming.filter(awake), ...more].slice(0, REPEAT_SLOTS).map((date) => ({
      identifier: repeatId(item.id, date),
      date,
      body: item.nudge ?? item.title,
      kind: "repeat" as const,
      itemId: item.id,
      title: item.title,
      ...(item.alarm ? { alarm: true } : {}),
    }));
  }

  const out: PlannedNotification[] = [];
  const clearFor = (d: Date): string => opts.clearText(item.title, due ?? d);
  if (opts.alwaysDirect) {
    out.push({ identifier: clearId(item.id), date: remind, body: clearFor(remind), kind: "clear", itemId: item.id });
  } else {
    out.push({ identifier: hintId(item.id), date: remind, body: item.nudge ?? item.title, kind: "hint", itemId: item.id });
    if (due) {
      // An alarm rings at the time itself; important items get the clear line then too.
      const clearAt = item.important || item.alarm ? due : new Date(due.getTime() - CLEAR_LEAD_MS);
      if (clearAt.getTime() > remind.getTime()) {
        out.push({ identifier: clearId(item.id), date: clearAt, body: clearFor(clearAt), kind: "clear", itemId: item.id });
      }
    }
  }
  // Afterwards: "how did it go?" The server writes the real question into the chat at the same time.
  const follow = item.follow_up_at ? new Date(item.follow_up_at) : null;
  if (follow && opts.followupText && awake(follow)) {
    out.push({ identifier: followupId(item.id), date: follow, body: opts.followupText(item.title), kind: "followup", itemId: item.id });
  }
  return out
    .filter((n) => n.date.getTime() > opts.now.getTime())
    .map((n) => ({ ...n, title: item.title, ...(item.alarm && n.kind !== "followup" ? { alarm: true } : {}) }));
}

/** "{title} at {time}" templating for i18n strings. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
