import type { FastifyInstance } from "fastify";
import {
  createCashAccount, createCashCategory, createCashMethod, deleteCashAccount, deleteCashCategory, deleteCashMethod, listCashAccounts,
  listCashCategories, listCashMethods, orderCashAccounts, orderCashCategories, orderCashMethods, renameCashMethod, updateCashAccount,
  updateCashCategory,
} from "./cash-lists.service";
import { applyImport, previewImport } from "./cash-import.service";
import {
  accountInput, applyInput, createEntryInput, previewInput, entryParam, listInput, openingInput, orderInput, registerQuery, updateAccountInput,
  updateEntryInput, updateListInput, yearInput, yearParam,
} from "./cash.schema";
import { addYear, assertCanManageCash, createEntry, deleteEntry, getRegister, removeYear, setOpening, updateEntry } from "./cash.service";
import { getStatement } from "./statement.service";

// The register of the team's money, and its three lists, under /api/treasury (app.ts gives the prefix). Only the treasury and the admins (every service checks it).
export async function cashRoutes(app: FastifyInstance) {
  // a calendar year (?year=2026, default this one) or the season chosen in the site (?by=season)
  app.get("/register", (request) => getRegister(registerQuery.parse(request.query)));
  app.post("/entries", async (request, reply) => reply.code(201).send(await createEntry(createEntryInput.parse(request.body))));
  app.patch("/entries/:id", (request) => updateEntry(entryParam.parse(request.params).id, updateEntryInput.parse(request.body)));
  app.delete("/entries/:id", async (request, reply) => {
    await deleteEntry(entryParam.parse(request.params).id);
    return reply.code(204).send();
  });
  // the financial statement of a period, as the sheet of the treasury works it out
  app.get("/statement", (request) => getStatement(registerQuery.parse(request.query)));
  // the years added by hand, so that a year can be opened before it has anything
  app.post("/years", async (request, reply) => reply.code(201).send(await addYear(yearInput.parse(request.body))));
  app.delete("/years/:year", async (request, reply) => {
    await removeYear(yearParam.parse(request.params).year);
    return reply.code(204).send();
  });
  app.put("/openings", async (request, reply) => {
    await setOpening(openingInput.parse(request.body));
    return reply.code(204).send();
  });

  // the sheet of the treasury: a check that saves nothing, then the two ways of applying it
  app.post("/import/preview", { bodyLimit: 5_000_000 }, (request) => {
    const { year, outside, accountMap, ...sheet } = previewInput.parse(request.body);
    return previewImport(sheet, { year, outside, accountMap });
  });
  app.post("/import", { bodyLimit: 5_000_000 }, (request) => applyImport(applyInput.parse(request.body)));

  app.get("/categories", async () => (await assertCanManageCash(), listCashCategories()));
  app.post("/categories", async (request, reply) => reply.code(201).send(await createCashCategory(listInput.parse(request.body))));
  app.patch("/categories/:id", async (request, reply) => {
    await updateCashCategory(entryParam.parse(request.params).id, updateListInput.parse(request.body));
    return reply.code(204).send();
  });
  app.delete("/categories/:id", async (request, reply) => {
    await deleteCashCategory(entryParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.put("/categories/order", async (request, reply) => {
    await orderCashCategories(orderInput.parse(request.body).ids);
    return reply.code(204).send();
  });

  app.get("/methods", async () => (await assertCanManageCash(), listCashMethods()));
  app.post("/methods", async (request, reply) => reply.code(201).send(await createCashMethod(listInput.parse(request.body))));
  app.patch("/methods/:id", async (request, reply) => {
    await renameCashMethod(entryParam.parse(request.params).id, updateListInput.parse(request.body));
    return reply.code(204).send();
  });
  app.delete("/methods/:id", async (request, reply) => {
    await deleteCashMethod(entryParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.put("/methods/order", async (request, reply) => {
    await orderCashMethods(orderInput.parse(request.body).ids);
    return reply.code(204).send();
  });

  // the accounts (Cassa, Banca, Paypal and the ones added): a movement holds the key of its account, never its id
  app.get("/accounts", async () => (await assertCanManageCash(), listCashAccounts()));
  app.post("/accounts", async (request, reply) => reply.code(201).send(await createCashAccount(accountInput.parse(request.body))));
  app.patch("/accounts/:id", async (request, reply) => {
    await updateCashAccount(entryParam.parse(request.params).id, updateAccountInput.parse(request.body));
    return reply.code(204).send();
  });
  app.delete("/accounts/:id", async (request, reply) => {
    await deleteCashAccount(entryParam.parse(request.params).id);
    return reply.code(204).send();
  });
  app.put("/accounts/order", async (request, reply) => {
    await orderCashAccounts(orderInput.parse(request.body).ids);
    return reply.code(204).send();
  });
}
