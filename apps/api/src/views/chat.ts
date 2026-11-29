import { mayUseTemplate, type AppAction, type CreateItemAction } from "@fakkarni/shared";
import type { PrismaClient, User } from "../generated/prisma/client";
import { card } from "../chat/actions";
import type { StoredCard } from "../chat/cards";
import { flexActions } from "../pipeline/flex";
import { readQuestion } from "../pipeline/questions";
import type { ReplyLang } from "../pipeline/rules";
import { answerView } from "./answer";
import { listTemplates, pinView, saveTemplate } from "./store";

/**
 * Conversation step 1a⁗′ (2026-11-28, "every feature fully flexible" step 3): views in words and
 * templates by rules, no AI call. It runs the same flex step the eval runs (evals/flex3), so what
 * is measured is what answers:
 *  - "وريني مصاريف الأكل الشهر ده" / "what does Omar owe me": the answer from the user's own rows;
 *  - "ثبتلي … على النهارده": the same, pinned on Today (Undo takes it off);
 *  - "اعمل قالب لشنطة المدرسة: كراسات، أقلام": saved (Undo);
 *  - "استخدم قالب شنطة المدرسة بكرة 7": its things become plans.
 */

export interface ViewsTurn {
  text: string;
  cards: StoredCard[];
  create_items: CreateItemAction[];
}

const KINDS = new Set(["show_view", "pin_view", "save_template", "use_template"]);

/** The flex step's view or template action for one message, or null (pure apart from loading templates when the message may use one). */
export async function viewOrTemplate(prisma: PrismaClient, userId: string, text: string, nowLocal: string): Promise<{ action: AppAction; create_items: CreateItemAction[] } | null> {
  const templates = mayUseTemplate(text) ? await listTemplates(prisma, userId) : [];
  const out = flexActions({ create_items: [], update_items: [], app_actions: [] as AppAction[] }, { text, nowLocal, openItems: [], templates });
  const action = (out.app_actions ?? []).find((a) => KINDS.has(a.kind));
  return action ? { action, create_items: action.kind === "use_template" ? out.create_items : [] } : null;
}

export async function viewsFastPath(prisma: PrismaClient, user: Pick<User, "id" | "timezone" | "city">, text: string, nowLocal: string, lang: ReplyLang, now: Date): Promise<ViewsTurn | null> {
  const found = await viewOrTemplate(prisma, user.id, text, nowLocal);
  if (!found) return null;
  const l = lang === "english" ? "en" : "ar";
  const a = found.action;
  if ((a.kind === "show_view" || a.kind === "pin_view") && a.view) {
    // A question the older answers already cover ("what do I have this week?": plans by their own time,
    // repeating ones apart) keeps that answer; views add the rest and pinning.
    if (a.kind === "show_view" && readQuestion(text)) return null;
    const res = await answerView(prisma, user, a.view, now, l);
    if (a.kind === "show_view") {
      return { text: res.lines.join("\n"), cards: [card(lang, "show_view", "done", `${res.label}: ${res.value}`, res.route)], create_items: [] };
    }
    const { pinned, added } = await pinView(prisma, user.id, a.view);
    const tail = added ? (l === "en" ? "Pinned on Today 📌" : "ثبتها في النهارده 📌") : l === "en" ? "Already on Today 📌" : "موجودة في النهارده من قبل 📌";
    return {
      text: `${res.lines.join("\n")}\n${tail}`,
      cards: [card(lang, "pin_view", "done", `${res.label}: ${res.value}`, "/today", undefined, added ? { kind: "unpin_view", viewId: pinned.id } : undefined)],
      create_items: [],
    };
  }
  if (a.kind === "save_template" && a.name && a.things?.length) {
    const { template, previous } = await saveTemplate(prisma, user.id, a.name, a.things);
    const n = a.things.length;
    const reply = l === "en"
      ? `Saved «${template.name}» (${n} things). Say «use ${template.name}» whenever you need it ✨`
      : `حفظت «${template.name}» (${n} حاجات). قولي «استخدم ${template.name}» وقت ما تحتاجه ✨`;
    return { text: reply, cards: [card(lang, "save_template", "done", l === "en" ? `Template «${template.name}» · ${n}` : `قالب «${template.name}» · ${n}`, "/upcoming", undefined, { kind: "template", templateId: template.id, previous })], create_items: [] };
  }
  if (a.kind === "use_template" && a.name && found.create_items.length) {
    await prisma.template.updateMany({ where: { userId: user.id, name: a.name }, data: { uses: { increment: 1 } } });
    const first = found.create_items[0]!;
    const at = first.remind_at_local ?? first.due_at_local;
    const when = at ? ` · ${at.slice(0, 10) === nowLocal.slice(0, 10) ? (l === "en" ? "today" : "النهارده") : at.slice(5, 10)}${first.remind_at_local ? ` ${at.slice(11, 16)}` : ""}` : "";
    const reply = l === "en"
      ? `Done: «${a.name}» is on your plans (${found.create_items.length} things${when}) ✅`
      : `تمام: «${a.name}» في مواعيدك (${found.create_items.length} حاجات${when}) ✅`;
    return { text: reply, cards: [], create_items: found.create_items };
  }
  return null;
}
