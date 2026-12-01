import type { CalcLine, Phase } from "@erp/calc";
import { contracts } from "../../core/contracts";
import { fixedTables, type FixedColumn } from "../../platform/platform.public";
import { listCategories } from "../../platform/lookups/lookups.service";
import { allSeasons } from "../../platform/seasons/seasons.service";
import { computedSeason } from "./budget.service";
import { listPriorities } from "./priorities.service";

// What the budget publishes (docs/registry-tabelle-fisse.md): its lines, of every season, as the pages of the areas show them.

const PHASE_NAME: Record<Phase, string> = { estimate: "Expected", actual: "Actual" };
const PHASES: Phase[] = ["estimate", "actual"];

const phaseColumns = (phase: Phase): FixedColumn[] => {
  const name = (text: string) => `${PHASE_NAME[phase]} ${text}`;
  return [
    { key: `${phase}.quantity`, name: name("qty"), kind: "number", precision: 2 },
    { key: `${phase}.unitCost`, name: name("net unit cost"), kind: "number", precision: 4 },
    { key: `${phase}.net`, name: name("net"), kind: "money" },
    { key: `${phase}.vat`, name: name("VAT"), kind: "money" },
    { key: `${phase}.outflow`, name: name("outflow"), kind: "money" },
    { key: `${phase}.fund`, name: name("cash from"), kind: "choice" },
    { key: `${phase}.supplier`, name: name("bought from"), kind: "choice" },
    { key: `${phase}.purchaseDate`, name: name("purchase date"), kind: "date" },
    { key: `${phase}.arrivalDate`, name: name("arrival date"), kind: "date" },
  ];
};

/** What a phase of a line has; nothing when nothing is written in it. */
function phaseValues(line: CalcLine, phase: Phase): Record<string, unknown> {
  const calc = line[phase];
  if (!calc.figures) return {};
  return {
    [`${phase}.quantity`]: calc.figures.quantityMilli / 1000,
    [`${phase}.unitCost`]: calc.unitPriceE4.net / 10_000,
    [`${phase}.net`]: calc.amounts.netCents,
    [`${phase}.vat`]: calc.amounts.vatCents,
    [`${phase}.outflow`]: calc.amounts.outflowCents,
    [`${phase}.fund`]: calc.fundName,
    [`${phase}.supplier`]: calc.supplierName,
    [`${phase}.purchaseDate`]: calc.purchaseDate,
    [`${phase}.arrivalDate`]: calc.arrivalDate,
  };
}

contracts.declare(fixedTables, "budget", {
  key: "budget-line",
  section: "Budget",
  name: "Budget lines",
  description: "The lines of the budget of every season, as the pages of the areas show them.",
  title: "item",
  // the budget is for everybody who signs in
  canRead: () => true,
  canManage: (user) => user.role === "admin",
  columns: [
    { key: "season", name: "Season", kind: "choice" },
    { key: "area", name: "Area", kind: "choice" },
    { key: "project", name: "Project", kind: "choice" },
    { key: "item", name: "Item", kind: "text" },
    { key: "brand", name: "Brand", kind: "text" },
    { key: "model", name: "Model", kind: "text" },
    { key: "category", name: "Category", kind: "choice", label: "category", choices: async () => (await listCategories()).map((name) => ({ name, ref: name })) },
    { key: "priority", name: "Priority", kind: "choice", label: "priority", choices: async () => (await listPriorities()).map((name) => ({ name, ref: name })) },
    { key: "car", name: "Car", kind: "choice" },
    { key: "note", name: "Note", kind: "longtext" },
    ...PHASES.flatMap(phaseColumns),
    { key: "paid", name: "Paid", kind: "money", description: "What the payments of the register have paid of the line." },
  ],
  rows: async () => {
    const seasons = await allSeasons();
    const rows = [];
    for (const season of seasons) {
      const { lines } = await computedSeason(season);
      // the lines of the derived area (ADMINISTRATION) are not rows of the budget
      for (const line of lines.filter((l) => l.id > 0)) {
        const values = {
          season: season.name,
          area: line.areaName,
          project: line.projectName,
          item: line.item,
          brand: line.brand,
          model: line.model,
          category: line.category,
          priority: line.priority,
          car: seasons.find((s) => s.id === (line.carSeasonId ?? season.id))?.car,
          note: line.note,
          ...phaseValues(line, "estimate"),
          ...phaseValues(line, "actual"),
          paid: line.actual.figures ? line.actual.paidCents : null,
        };
        rows.push({ id: line.id, values });
      }
    }
    return rows;
  },
});
