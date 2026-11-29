import type { FastifyPluginAsync, preHandlerAsyncHookHandler } from "fastify";
import { z } from "zod";
import { readPinnedViews, type ViewAnswer } from "@fakkarni/shared";
import type { PrismaClient } from "../generated/prisma/client";
import { answerView } from "../views/answer";
import { toWireTemplate, unpinView } from "../views/store";

export interface ViewRoutesOptions {
  prisma: PrismaClient;
  authenticate: preHandlerAsyncHookHandler;
  now?: () => Date;
}

const IdParam = z.object({ id: z.uuid() });

/**
 * Views pinned on Today and saved templates (step 3 of "every feature fully flexible"). Both are
 * made from the chat ("ثبتلي …", "اعمل قالب …"): GET /views (each pinned view with its answer),
 * DELETE /views/:id, GET /templates, DELETE /templates/:id. Free; no AI.
 */
export const viewRoutes: FastifyPluginAsync<ViewRoutesOptions> = async (app, opts) => {
  const { prisma } = opts;
  const now = opts.now ?? (() => new Date());
  app.addHook("preHandler", opts.authenticate);

  app.get("/views", async (req) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id }, select: { pinnedViews: true, timezone: true, city: true, language: true } });
    const lang = u.language === "en" ? "en" : "ar";
    const at = now();
    const views: ViewAnswer[] = await Promise.all(
      readPinnedViews(u.pinnedViews).map(async (v) => {
        const { id, ...view } = v;
        const res = await answerView(prisma, { id: req.user.id, timezone: u.timezone, city: u.city }, view, at, lang);
        return { id, view, label: res.label, value: res.value, route: res.route };
      }),
    );
    return { views };
  });

  app.delete("/views/:id", async (req, reply) => {
    const params = z.object({ id: z.string().min(1).max(64) }).safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_request" });
    if (!(await unpinView(prisma, req.user.id, params.data.id))) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });

  app.get("/templates", async (req) => {
    const rows = await prisma.template.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: "desc" }, take: 50 });
    return { templates: rows.map(toWireTemplate) };
  });

  app.delete("/templates/:id", async (req, reply) => {
    const params = IdParam.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_request" });
    const r = await prisma.template.deleteMany({ where: { id: params.data.id, userId: req.user.id } });
    if (!r.count) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });
};
