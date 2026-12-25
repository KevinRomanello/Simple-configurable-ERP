import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { id } from "../../core/validation";
import { receiptOfPurchaseInput } from "../../modules/inventory/inventory.public";
import { itemOfLine, setItemOfLine } from "./works.service";
import { listPending, listProjects, receiveFromLine } from "./pending.service";

const lineParam = z.object({ lineId: id });

// What needs both the inventory and the budget, under /api/inventory-budget (app.ts gives the prefix). The services check who may: the people
// who keep the inventory.
export async function inventoryBudgetRoutes(app: FastifyInstance) {
  app.get("/pending", () => listPending());
  app.get("/projects", () => listProjects());
  // the item a line was done on (a machining): who may change the line ties it
  app.get("/lines/:lineId/item", (request) => itemOfLine(lineParam.parse(request.params).lineId));
  app.put("/lines/:lineId/item", async (request, reply) => {
    await setItemOfLine(lineParam.parse(request.params).lineId, z.object({ itemId: id.nullable() }).parse(request.body).itemId);
    return reply.code(204).send();
  });
  app.post("/pending/:lineId/receive", async (request, reply) =>
    reply.code(201).send(await receiveFromLine(lineParam.parse(request.params).lineId, receiptOfPurchaseInput.parse(request.body))),
  );
}
