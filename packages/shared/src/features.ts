/**
 * Which features people actually touch each week, and the rule that tucks away the ones almost
 * nobody uses (core-loop thread, 2026-11-28: "hide features that fewer than 5% of users touch
 * each week"). Pure: the server counts, this decides; the phone reads the answer from GET /me.
 *
 * Hiding follows the Layout map: a hidden feature loses its entry points (a circle tile, a row in
 * the chat's "+", a Me row) for people who have nothing in it. Its routes still work, Zaki can
 * still do it from the chat, and anyone who already uses it keeps seeing it. The core loop
 * (chat, Today, People, Daftar, tasks, Me) is never hidden.
 */

export const HIDEABLE_FEATURES = ["trackers", "gameya", "care", "lists", "homework", "splits", "receipts", "news", "places", "forward", "session"] as const;
export type HideableFeature = (typeof HIDEABLE_FEATURES)[number];

/** Below this share of weekly active people a feature is tucked away. */
export const HIDE_BELOW_SHARE = 0.05;
/** Too few people to tell: nothing is hidden until this many are active in a week. */
export const MIN_WEEKLY_USERS_TO_HIDE = 200;
/** A feature younger than this has not had its chance yet. */
export const NEW_FEATURE_GRACE_DAYS = 28;

/** When each feature reached people (its grace period counts from here). */
export const FEATURE_SINCE: Record<HideableFeature, string> = {
  trackers: "2026-11-22",
  session: "2026-11-22",
  splits: "2026-11-23",
  receipts: "2026-11-23",
  homework: "2026-11-26",
  places: "2026-11-26",
  lists: "2026-11-26",
  gameya: "2026-11-27",
  care: "2026-11-27",
  news: "2026-11-27",
  forward: "2026-11-27",
};

export const tooNewAt = (now: Date): HideableFeature[] =>
  HIDEABLE_FEATURES.filter((f) => now.getTime() - Date.parse(`${FEATURE_SINCE[f]}T00:00:00Z`) < NEW_FEATURE_GRACE_DAYS * 86400_000);

/** Screens (route patterns as the phone reports them) and event names that count as touching a feature. */
const TOUCH: Record<HideableFeature, { routes: string[]; events: string[] }> = {
  trackers: { routes: ["/trackers", "/tracker", "/circle/trackers"], events: ["app:tracker_suggest_tapped", "tracker_created", "tracker_logged"] },
  gameya: { routes: ["/gameya"], events: ["app:gameya_created", "app:gameya_paid"] },
  care: { routes: ["/care", "/circle/care"], events: ["app:care_med_added", "app:care_dose_marked"] },
  lists: { routes: ["/list"], events: ["app:list_item_added", "app:list_item_done", "app:list_trip", "app:list_link_sent"] },
  homework: { routes: ["/homework", "/circle/homework", "/pocket"], events: ["app:homework_handed_in", "app:homework_help", "app:homework_check", "app:homework_plan_sent", "app:pocket_paid"] },
  splits: { routes: ["/split"], events: ["app:split_created", "app:split_to_daftar", "app:split_card_shared"] },
  receipts: { routes: ["/receipt"], events: ["app:receipt_read"] },
  news: { routes: ["/me/news"], events: [] },
  places: { routes: ["/places"], events: [] },
  forward: { routes: ["/forward"], events: ["app:forward_in", "app:forward_sent"] },
  session: { routes: ["/session"], events: [] },
};

/** The feature a screen belongs to, or null (core screens and anything unknown). */
export function featureOfScreen(route: string): HideableFeature | null {
  const path = route.split("?")[0]!;
  for (const f of HIDEABLE_FEATURES) if (TOUCH[f].routes.some((r) => path === r || path.startsWith(`${r}/`))) return f;
  return null;
}

/** The feature an event counts for, or null. */
export function featureOfEvent(name: string): HideableFeature | null {
  for (const f of HIDEABLE_FEATURES) if (TOUCH[f].events.includes(name)) return f;
  return null;
}

export interface FeatureTouch {
  /** People active in the week (sent a message or opened the app). */
  activeUsers: number;
  /** People who touched each feature in the week. */
  touched: Partial<Record<HideableFeature, number>>;
  /** Features that came out less than NEW_FEATURE_GRACE_DAYS ago (no verdict yet). */
  tooNew?: readonly HideableFeature[];
}

export interface FeatureShare {
  feature: HideableFeature;
  users: number;
  share: number;
  hidden: boolean;
}

/** Each feature's weekly share, and whether it is hidden. Nothing is hidden on too little data. */
export function featureShares({ activeUsers, touched, tooNew = [] }: FeatureTouch): FeatureShare[] {
  const enough = activeUsers >= MIN_WEEKLY_USERS_TO_HIDE;
  return HIDEABLE_FEATURES.map((feature) => {
    const users = touched[feature] ?? 0;
    const share = activeUsers ? users / activeUsers : 0;
    return { feature, users, share, hidden: enough && !tooNew.includes(feature) && share < HIDE_BELOW_SHARE };
  });
}

export const hiddenFeatures = (t: FeatureTouch): HideableFeature[] => featureShares(t).filter((s) => s.hidden).map((s) => s.feature);

/** A feature's entry point shows unless it is hidden and this person has nothing in it. */
export const showsFeature = (hidden: readonly string[] | undefined, feature: HideableFeature, inUse = false) => inUse || !(hidden ?? []).includes(feature);
