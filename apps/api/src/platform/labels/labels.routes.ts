import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { shortText } from "../../core/validation";
import { LABEL_COLORS } from "../platform.public";
import { listLabels, setLabel } from "./labels.service";

const labelParam = z.object({ kind: shortText(60), key: shortText(60) });
const body = z.object({ color: z.enum(LABEL_COLORS).nullable(), name: shortText(60).nullable() }).partial();

// The labels (docs/etichette.md): anyone signed in reads them, the service lets only an admin change them.
export async function labelsRoutes(app: FastifyInstance) {
  app.get("/labels", () => listLabels());
  app.put("/labels/:kind/:key", async (request, reply) => {
    const { kind, key } = labelParam.parse(request.params);
    await setLabel(kind, key, body.parse(request.body));
    return reply.code(204).send();
  });
}
