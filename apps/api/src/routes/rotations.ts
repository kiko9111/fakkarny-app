import type { FastifyPluginAsync, preHandlerAsyncHookHandler } from "fastify";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client";
import { toWireRotation } from "../rotations/store";

export interface RotationRoutesOptions {
  prisma: PrismaClient;
  authenticate: preHandlerAsyncHookHandler;
}

const IdParam = z.object({ id: z.uuid() });

/**
 * Chores by turns: GET /rotations (the ones the caller set up, and the ones they take a turn in),
 * POST /rotations/:id/stop (the creator), POST /rotations/:id/skip (the creator: the next turn
 * goes to the person after). Set up from the chat (rotate_chore card). Free; no AI.
 */
export const rotationRoutes: FastifyPluginAsync<RotationRoutesOptions> = async (app, opts) => {
  const { prisma } = opts;
  app.addHook("preHandler", opts.authenticate);

  app.get("/rotations", async (req) => {
    const rows = await prisma.rotation.findMany({
      where: { active: true, OR: [{ userId: req.user.id }, { people: { array_contains: [{ user_id: req.user.id }] } }] },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { rotations: rows.map((r) => ({ ...toWireRotation(r), mine: r.userId === req.user.id })) };
  });

  for (const action of ["stop", "skip"] as const) {
    app.post(`/rotations/:id/${action}`, async (req, reply) => {
      const params = IdParam.safeParse(req.params);
      if (!params.success) return reply.code(400).send({ error: "invalid_request" });
      const r = await prisma.rotation.findFirst({ where: { id: params.data.id, userId: req.user.id } });
      if (!r) return reply.code(404).send({ error: "not_found" });
      const after = await prisma.rotation.update({ where: { id: r.id }, data: action === "stop" ? { active: false } : { turn: r.turn + 1 } });
      return { rotation: { ...toWireRotation(after), mine: true } };
    });
  }
};
