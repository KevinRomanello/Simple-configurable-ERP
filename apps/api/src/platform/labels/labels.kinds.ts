import { contracts } from "../../core/contracts";
import { category, vatRate } from "../../db/schema/platform";
import { labelKinds } from "../platform.public";

// The core's own lists whose entries are shown as labels. The rows that use them hold the name of the category and the rate, not the id.

contracts.declare(labelKinds, "platform", {
  kind: "category",
  title: "Categories",
  refs: async (db) => new Map((await db.select({ id: category.id, name: category.name }).from(category)).map((c) => [String(c.id), c.name])),
});

contracts.declare(labelKinds, "platform", {
  kind: "vat-rate",
  title: "VAT rates",
  refs: async (db) => new Map((await db.select({ id: vatRate.id, rate: vatRate.rate }).from(vatRate)).map((r) => [String(r.id), String(Number(r.rate))])),
});
