import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { id, shortText } from "../../core/validation";
import { getFixedSponsorRates, getSettings, getVatRules, updateCalculation } from "./lookups.service";
import { createPriority, deletePriority, listPriorities, orderPriorities, readPriorities, renamePriority } from "./priorities.service";

const percent = z.number().min(0).max(100).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-9, "At most two decimals");
const compare = z.enum(["day", "month"]);
const idParam = z.object({ id });
const priorityBody = z.object({ name: shortText(60) });

// The budget's lists and switches, under /api/budget (app.ts gives the prefix): anyone signed in reads them, only an admin changes them
// (the services check it).
export async function budgetLookupsRoutes(app: FastifyInstance) {
  app.get("/lookups/priorities", () => listPriorities());
  app.get("/settings/priorities", () => readPriorities());
  app.post("/settings/priorities", async (request, reply) => reply.code(201).send(await createPriority(priorityBody.parse(request.body).name)));
  app.patch("/settings/priorities/:id", async (request, reply) => {
    await renamePriority(idParam.parse(request.params).id, priorityBody.parse(request.body).name);
    return reply.code(204).send();
  });
  app.delete("/settings/priorities/:id", async (request, reply) => {
    await deletePriority(idParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.put("/settings/priorities/order", async (request, reply) => {
    await orderPriorities(z.object({ ids: z.array(id).max(500) }).parse(request.body).ids);
    return reply.code(204).send();
  });
  app.get("/lookups/sponsor-rates", () => getFixedSponsorRates());
  app.get("/lookups/vat-rules", () => getVatRules());
  app.get("/lookups/settings", () => getSettings());
  app.patch("/settings/calculation", async (request, reply) => {
    const body = z
      .object({
        varianceThreshold: z.number().min(0).max(1).optional(),
        vatBaseWhenTotalSponsor: z.enum(["net", "net-minus-sponsor"]).optional(),
        inflowVatRate: percent.optional(),
        bankCompare: z.object({ summary: compare.optional(), timeline: compare.optional() }).optional(),
      })
      .parse(request.body);
    await updateCalculation(body);
    return reply.code(204).send();
  });
}
