import type { FastifyBaseLogger } from "fastify";
import { readRule, ruleOccurrences, turnOf, type RepeatRule, type Rotation as WireRotation } from "@fakkarni/shared";
import type { PrismaClient, Rotation, User } from "../generated/prisma/client";
import { postUpdate } from "../daftar/store";
import { pushNotices, type Notice } from "../proactive/notify";
import type { PushSender } from "../proactive/push";
import { langOf } from "../tasks/store";

/**
 * Chores that rotate between people (2026-11-28, step 2 of "every feature fully flexible").
 * Set up from the chat (rotate_chore card, confirmed by the creator). Each time it comes round,
 * the person whose turn it is hears it: a Zaki member gets a chat line + push; for anyone else the
 * creator is told whose turn it is. Free, no AI call, outside Zaki's daily budget (the user asked).
 */

export interface TurnPerson {
  name: string;
  user_id: string | null;
}

export const readPeople = (json: unknown): TurnPerson[] =>
  Array.isArray(json)
    ? json.flatMap((p) => (p && typeof p === "object" && typeof (p as TurnPerson).name === "string" ? [{ name: (p as TurnPerson).name, user_id: typeof (p as TurnPerson).user_id === "string" ? (p as TurnPerson).user_id : null }] : []))
    : [];

export async function createRotation(
  prisma: PrismaClient,
  user: Pick<User, "id" | "timezone">,
  b: { circleId: string | null; title: string; people: TurnPerson[]; rule: RepeatRule },
  now: Date,
): Promise<Rotation> {
  const next = ruleOccurrences(b.rule, user.timezone, now, 1)[0] ?? null;
  return prisma.rotation.create({
    data: { userId: user.id, circleId: b.circleId, title: b.title, people: b.people as never, repeatRule: b.rule as never, timeZone: user.timezone, nextAt: next, active: Boolean(next) },
  });
}

export function toWireRotation(r: Rotation): WireRotation {
  const people = readPeople(r.people);
  return { id: r.id, circle_id: r.circleId, title: r.title, people, turn: people.length ? r.turn % people.length : 0, next_at: r.nextAt?.toISOString() ?? null, repeat_rule: readRule(r.repeatRule), active: r.active, mine: false };
}

export function turnLine(lang: "ar" | "en", who: "you" | string, title: string): string {
  if (who === "you") return lang === "en" ? `Your turn today: «${title}» 🙌` : `النهارده دورك في «${title}» 🙌`;
  return lang === "en" ? `Today it's ${who}'s turn: «${title}»` : `النهارده الدور على ${who} في «${title}»`;
}

/**
 * Every minute (with the care tick): rotations whose time came. Each is claimed by moving next_at
 * on (only if no other tick moved it first), so a turn goes out once. Returns chat lines written.
 */
export async function runRotationTick(deps: { prisma: PrismaClient; push?: PushSender; log?: FastifyBaseLogger }, now = new Date()): Promise<number> {
  const { prisma } = deps;
  const due = await prisma.rotation.findMany({ where: { active: true, nextAt: { lte: now } }, include: { user: { select: { id: true, language: true, name: true } } }, take: 200 });
  const notices: Notice[] = [];
  let written = 0;
  for (const r of due) {
    const rule = readRule(r.repeatRule);
    const people = readPeople(r.people);
    const next = rule ? (ruleOccurrences(rule, r.timeZone, now, 1)[0] ?? null) : null;
    const claimed = await prisma.rotation.updateMany({ where: { id: r.id, nextAt: r.nextAt }, data: { nextAt: next, active: Boolean(next), turn: r.turn + 1 } });
    if (!claimed.count || !people.length) continue;
    // More than 2 hours late (the server was down): skip saying it, just move on.
    if (now.getTime() - (r.nextAt?.getTime() ?? 0) > 2 * 3600_000) continue;
    const person = turnOf(people, r.turn)!;
    const at = r.nextAt!.getTime();
    if (person.user_id) {
      const member = person.user_id === r.userId ? r.user : await prisma.user.findUnique({ where: { id: person.user_id }, select: { id: true, language: true } });
      if (member) {
        const text = turnLine(langOf(member), "you", r.title);
        await postUpdate(prisma, member.id, `turn:${r.id}:${at}:${member.id}`, text, now);
        notices.push({ userId: member.id, text });
        written++;
      }
    }
    if (person.user_id !== r.userId) {
      const text = turnLine(langOf(r.user), person.name, r.title);
      await postUpdate(prisma, r.userId, `turn:${r.id}:${at}:${r.userId}`, text, now);
      notices.push({ userId: r.userId, text });
      written++;
    }
  }
  if (notices.length) void pushNotices(prisma, deps.push, notices, deps.log);
  return written;
}
