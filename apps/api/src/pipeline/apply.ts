import { mergeDetails, readDetails, readRule, ruleOccurrences, type FriendResponse } from "@fakkarni/shared";
import { Prisma, type Item, type Memory, type Message, type PrismaClient, type User } from "../generated/prisma/client";
import { localToUtc } from "../lib/time";
import { finishForItems } from "../tasks/store";

type Tx = Prisma.TransactionClient;

export const replyClientId = (userClientId: string, n: number) => `${userClientId}:reply:${n}`;

/** Local wall-clock → UTC; null if missing or unparseable (never throw on model output). */
export function safeLocalToUtc(local: string | undefined, tz: string): Date | null {
  if (!local) return null;
  try {
    const d = localToUtc(local, tz);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

export interface ApplyInput {
  user: User;
  message: Message;
  replies: string[];
  response: Pick<FriendResponse, "create_items" | "update_items" | "save_memories">;
  now: Date;
  /** Message kind of the stored replies (default "chat"). */
  replyKind?: "chat" | "upsell";
}

export interface ApplyResult {
  replies: Message[];
  items: Item[];
  memories: Memory[];
  notices: { userId: string; text: string }[];
}

/**
 * Apply validated actions in one transaction (PRD §6 pipeline step 4).
 * Updates only touch the user's own open items; unknown ids are ignored.
 */
export async function applyActions(prisma: PrismaClient, input: ApplyInput): Promise<ApplyResult> {
  const { user, message, now } = input;
  const tz = user.timezone;

  // Replies only (most chat turns): one statement, no transaction round trips around it.
  const r = input.response;
  if (!r.create_items.length && !r.update_items.length && !r.save_memories.length) {
    return { replies: await writeReplies(prisma, input), items: [], memories: [], notices: [] };
  }

  return prisma.$transaction(async (tx: Tx) => {
    const items: Item[] = [];
    let notices: { userId: string; text: string }[] = [];
    const memories: Memory[] = [];

    for (const c of input.response.create_items) {
      const dueAt = safeLocalToUtc(c.due_at_local, tz);
      let remindAt = safeLocalToUtc(c.remind_at_local, tz);
      // A reminder always needs a nudge time; fall back to the due time.
      if (c.type === "reminder" && !remindAt) remindAt = dueAt;
      // "Every hour, starting now": no time given, so the first one is one interval from now.
      // A repeat rule (code read it from the message) wins over the plain interval.
      const repeat = c.repeat_rule ? null : (c.repeat_every_minutes ?? null);
      if (repeat && !remindAt) remindAt = new Date(now.getTime() + repeat * 60_000);
      items.push(
        await tx.item.create({
          data: {
            userId: user.id,
            type: c.type,
            title: c.title,
            dueAt,
            remindAt,
            // A repeating reminder has no single "after" moment to ask about.
            followUpAt: repeat || c.repeat_rule ? null : safeLocalToUtc(c.follow_up_at_local, tz),
            repeatEveryMinutes: repeat,
            ...(c.repeat_rule ? { repeatRule: c.repeat_rule } : {}),
            ...(c.money ? { money: c.money } : {}),
            ...(c.details?.length ? { details: c.details } : {}),
            important: c.important ?? false,
            alarm: c.alarm ?? false,
            place: c.place ?? null,
            placeOn: c.place ? (c.place_on ?? "arrive") : null,
            nudge: c.nudge ?? null,
            debtPerson: c.debt?.person ?? null,
            debtAmount: c.debt?.amount ?? null,
            debtDirection: c.debt?.direction ?? null,
            sourceMessageId: message.id,
          },
        }),
      );
    }

    if (input.response.update_items.length) {
      const ids = input.response.update_items.map((u) => u.id);
      const rows = await tx.item.findMany({ where: { userId: user.id, id: { in: ids.filter(isUuid) } }, select: { id: true, repeatRule: true, details: true } });
      const owned = new Set(rows.map((r) => r.id));
      const rules = new Map(rows.map((r) => [r.id, readRule(r.repeatRule)]));
      const had = new Map(rows.map((r) => [r.id, readDetails(r.details)]));
      for (const u of input.response.update_items) {
        if (!owned.has(u.id)) continue;
        const data: Prisma.ItemUpdateInput = {};
        if (u.title) data.title = u.title;
        // Done on a reminder that repeats by a rule ("every Sunday", a monthly bill) is done for
        // this time: it moves to the next one, and closes only when none is left.
        const rule = u.status === "done" ? rules.get(u.id) : null;
        const next = rule ? ruleOccurrences(rule, tz, now, 1)[0] : undefined;
        if (rule && next) data.remindAt = next;
        else if (u.status) {
          data.status = u.status;
          data.doneAt = u.status === "done" ? now : null;
        }
        const due = safeLocalToUtc(u.due_at_local, tz);
        if (due) data.dueAt = due;
        const remind = safeLocalToUtc(u.remind_at_local, tz);
        if (remind) data.remindAt = remind;
        else if (due) data.remindAt = due; // moved without a new nudge time: nudge at the new time
        const follow = safeLocalToUtc(u.follow_up_at_local, tz);
        if (follow) data.followUpAt = follow;
        if (u.repeat_every_minutes) data.repeatEveryMinutes = u.repeat_every_minutes;
        if (u.repeat_rule) {
          data.repeatRule = u.repeat_rule;
          data.repeatEveryMinutes = null;
        } else if (u.repeat_rule === null) data.repeatRule = Prisma.DbNull;
        if (u.details?.length) data.details = mergeDetails(had.get(u.id), u.details);
        if (typeof u.alarm === "boolean") data.alarm = u.alarm;
        if (u.place) {
          data.place = u.place;
          data.placeOn = u.place_on ?? "arrive";
        }
        items.push(await tx.item.update({ where: { id: u.id }, data }));
      }
      // "خلصتها" in chat also finishes a task a circle member asked for.
      notices = await finishForItems(tx, input.response.update_items.filter((u) => u.status === "done" && owned.has(u.id)).map((u) => u.id), now);
    }

    for (const m of input.response.save_memories) {
      const existing = await tx.memory.findFirst({
        where: { userId: user.id, kind: m.kind, subject: { equals: m.subject, mode: "insensitive" } },
      });
      memories.push(
        existing
          ? await tx.memory.update({ where: { id: existing.id }, data: { content: m.content, lastUsedAt: now } })
          : await tx.memory.create({ data: { userId: user.id, kind: m.kind, subject: m.subject, content: m.content } }),
      );
    }

    const replies = await writeReplies(tx, input);

    return { replies, items, memories, notices };
  });
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** All of a turn's replies in one statement (one round trip, however many bubbles). */
async function writeReplies(db: Tx | PrismaClient, input: ApplyInput): Promise<Message[]> {
  const { user, message, now } = input;
  if (!input.replies.length) return [];
  const rows = await db.message.createManyAndReturn({
    data: input.replies.map((text, n) => ({
      userId: user.id,
      role: "friend" as const,
      kind: input.replyKind ?? "chat",
      text,
      clientId: replyClientId(message.clientId, n),
      // Keep replies strictly after the user message and in order.
      createdAt: new Date(Math.max(now.getTime(), message.createdAt.getTime()) + n + 1),
    })),
  });
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}
