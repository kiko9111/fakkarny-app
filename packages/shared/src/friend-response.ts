import { ItemMoney, RepeatRule } from "./repeat-rule";
import { ItemDetails } from "./details";
import { z } from "zod";
import { DebtDirection, ItemStatus, ItemType, MemoryKind } from "./enums";
import { AppAction, MAX_APP_ACTIONS } from "./chat-actions";
import { PlaceName, PlaceOn } from "./places";

/**
 * The structured output of one Claude call (PRD §6 "Response tool schema").
 * Every AI output is validated with this before anything is applied.
 *
 * Times from the model are *local* wall-clock ("2026-11-22T18:00"), resolved in
 * the user's timezone by the API before storage as UTC.
 */
export const LocalDateTime = z.iso.datetime({ local: true });

export const DebtDetails = z.object({
  person: z.string().min(1),
  amount: z.number().positive(),
  direction: DebtDirection,
});

export const CreateItemAction = z.object({
  type: ItemType,
  title: z.string().min(1),
  due_at_local: LocalDateTime.optional(),
  remind_at_local: LocalDateTime.optional(),
  follow_up_at_local: LocalDateTime.optional(),
  /** Medicine, flights, payments with penalties: get the clear version at due time (F5). */
  important: z.boolean().optional(),
  /** Ring like an alarm. Only when the user asks for an alarm or says yes to one; never by default. */
  alarm: z.boolean().optional(),
  /** Indirect friend question for the reminder notification, e.g. "Heading out soon? Traffic to Dokki is crazy 😅". */
  nudge: z.string().min(1).max(200).optional(),
  /** "Every hour" = 60, "every day" = 1440. The first occurrence is remind_at_local / due_at_local. */
  repeat_every_minutes: z.number().int().min(15).max(10080).optional(),
  debt: DebtDetails.optional(),
  /** Fire at a place instead of (or as well as) a time: the words the user used ("the supermarket"). Set by code (places.ts), not by the model. */
  place: PlaceName.optional(),
  place_on: PlaceOn.optional(),
  /** A repeat rule read from the message by code (repeat-rule.ts), never by the model. */
  repeat_rule: RepeatRule.optional(),
  /** A recurring bill or a debt's instalment, read by code. */
  money: ItemMoney.optional(),
  /** Details on the plan ("رقم الحجز: 4521", a link, an address): set by code (details.ts), never the model. */
  details: ItemDetails.optional(),
});
export type CreateItemAction = z.infer<typeof CreateItemAction>;

export const UpdateItemAction = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  status: ItemStatus.optional(),
  due_at_local: LocalDateTime.optional(),
  remind_at_local: LocalDateTime.optional(),
  follow_up_at_local: LocalDateTime.optional(),
  repeat_every_minutes: z.number().int().min(15).max(10080).optional(),
  alarm: z.boolean().optional(),
  /** A place to fire at (places.ts); set by code. */
  place: PlaceName.optional(),
  place_on: PlaceOn.optional(),
  /** A repeat rule read by code; null stops the rule. */
  repeat_rule: RepeatRule.nullable().optional(),
  /** Details added to a plan already there (merged with what it has). Set by code. */
  details: ItemDetails.optional(),
});
export type UpdateItemAction = z.infer<typeof UpdateItemAction>;

export const SaveMemoryAction = z.object({
  kind: MemoryKind,
  subject: z.string().min(1),
  content: z.string().min(1),
});
export type SaveMemoryAction = z.infer<typeof SaveMemoryAction>;

export const FriendResponse = z.object({
  /** 1–3 short messages, in the persona. */
  reply: z.array(z.string().min(1)).min(1).max(3),
  create_items: z.array(CreateItemAction).default([]),
  update_items: z.array(UpdateItemAction).default([]),
  save_memories: z.array(SaveMemoryAction).default([]),
  /** Things to do in the app: money, trackers, circles (chat-actions.ts). At most MAX_APP_ACTIONS a turn. */
  app_actions: z.array(AppAction).max(MAX_APP_ACTIONS).default([]),
  crisis: z.boolean().default(false),
});
export type FriendResponse = z.infer<typeof FriendResponse>;
