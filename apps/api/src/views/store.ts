import { randomUUID } from "node:crypto";
import { MAX_PINNED_VIEWS, MAX_TEMPLATE_ITEMS, readPinnedViews, sameView, type PinnedView, type SavedView, type Template as WireTemplate } from "@fakkarni/shared";
import type { PrismaClient, Template } from "../generated/prisma/client";

/**
 * Pinned views and templates (step 3 of "every feature fully flexible", 2026-11-28). Pinned views
 * live on the user (users.pinned_views, at most MAX_PINNED_VIEWS; a new one pushes out the oldest);
 * templates in their own table, one name per user.
 */

/** Pin a view; the same view again keeps its place. Returns the pinned view and whether it was new. */
export async function pinView(prisma: PrismaClient, userId: string, view: SavedView): Promise<{ pinned: PinnedView; added: boolean }> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { pinnedViews: true } });
  const list = readPinnedViews(u.pinnedViews);
  const same = list.find((v) => sameView(v, view));
  if (same) return { pinned: same, added: false };
  const pinned: PinnedView = { id: randomUUID(), ...view };
  const next = [...list, pinned].slice(-MAX_PINNED_VIEWS);
  await prisma.user.update({ where: { id: userId }, data: { pinnedViews: next as never } });
  return { pinned, added: true };
}

export async function unpinView(prisma: PrismaClient, userId: string, viewId: string): Promise<boolean> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { pinnedViews: true } });
  if (!u) return false;
  const list = readPinnedViews(u.pinnedViews);
  const next = list.filter((v) => v.id !== viewId);
  if (next.length === list.length) return false;
  await prisma.user.update({ where: { id: userId }, data: { pinnedViews: next as never } });
  return true;
}

export const readItems = (json: unknown): string[] => (Array.isArray(json) ? json.filter((x): x is string => typeof x === "string").slice(0, MAX_TEMPLATE_ITEMS) : []);

export const toWireTemplate = (t: Template): WireTemplate => ({ id: t.id, name: t.name, items: readItems(t.items) });

/** Save a template under its name (a template with that name gets the new things). */
export async function saveTemplate(prisma: PrismaClient, userId: string, name: string, items: string[]): Promise<{ template: Template; previous: string[] | null }> {
  const all = await prisma.template.findMany({ where: { userId }, select: { id: true, name: true, items: true } });
  const fold = (s: string) => s.trim().toLowerCase().replace(/^(?:ال|the )/, "");
  const old = all.find((t) => fold(t.name) === fold(name));
  const clean = items.map((i) => i.trim()).filter(Boolean).slice(0, MAX_TEMPLATE_ITEMS);
  if (old) {
    const template = await prisma.template.update({ where: { id: old.id }, data: { items: clean } });
    return { template, previous: readItems(old.items) };
  }
  const template = await prisma.template.create({ data: { userId, name: name.trim().slice(0, 60), items: clean } });
  return { template, previous: null };
}

export async function listTemplates(prisma: PrismaClient, userId: string): Promise<{ name: string; items: string[]; id: string }[]> {
  const rows = await prisma.template.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take: 50 });
  return rows.map((t) => ({ id: t.id, name: t.name, items: readItems(t.items) }));
}
