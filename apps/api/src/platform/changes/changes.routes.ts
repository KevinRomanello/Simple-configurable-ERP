import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { id } from "../../core/validation";
import { undoChanges } from "./changes.service";

// Ctrl+Z (docs/accesso-e-storico.md, §8.5): the site sends the numbers of a save it made (`X-Change-Ids`) and gets them undone.
export async function changesRoutes(app: FastifyInstance) {
  app.post("/changes/undo", (request) => undoChanges(z.object({ ids: z.array(id).min(1).max(100) }).parse(request.body).ids));
}
