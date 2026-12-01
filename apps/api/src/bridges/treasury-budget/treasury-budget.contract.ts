import { contracts } from "../../core/contracts";
import { auditLabels, auditText, bridgeInfo, labelKinds, permissionRules, undoRules } from "../../platform/platform.public";
import { inflowDeleting, inflowReceipts, linePayments, outsideBudgetOf, registerBank, registerSponsorship } from "../../modules/budget/budget.public";
import { entryChanging, entryLinks, registerTotalAt, sponsorshipMoneyBetween } from "../../modules/treasury/treasury.public";
import { assertCanDeleteInflow, assertLinksHold, linksOfEntries, paymentsOfLines, receiptsOf } from "./links.service";
import { loadOutsideBudget } from "./outside-budget.service";
import { treasuryBudgetUndo } from "./treasury-budget.undo";

// What the bridge between the register and the budget does for both (docs/moduli-architettura.md, §5 and §8): it answers what the budget asks
// of the register (the BANK, the inflows that arrived, the sponsorship money, what the payments paid, what is outside the budget), what the register
// asks of the budget (what each movement is tied to, whether it may change), and it lets the treasury also change the inflows. The bridge is on only
// when both are on, so without it the budget has its plain answers and the register shows nothing tied. It is read when the server starts (wiring.ts).

const OWNER = "treasury-budget";

// --- what the budget asks of the register ----------------------------------------------------------

// the BANK is the money of the accounts that count in the total (Settings › Register › Accounts)
contracts.fill(registerBank, OWNER, async (reader, { day }) => {
  const total = await registerTotalAt(reader, day);
  return total === null ? null : { amountCents: total };
});
contracts.fill(inflowReceipts, OWNER, (reader, { inflowIds }) => receiptsOf(reader, inflowIds));
contracts.fill(registerSponsorship, OWNER, async (reader, range) =>
  (await sponsorshipMoneyBetween(reader, range)).map((e) => ({ id: e.id, description: e.description, on: e.on, cents: e.cents })),
);
contracts.fill(linePayments, OWNER, (reader, { lineIds }) => paymentsOfLines(reader, lineIds));
contracts.fill(outsideBudgetOf, OWNER, (reader, { season, area }) => loadOutsideBudget(reader, season, area));

// --- what the register asks of the budget -----------------------------------------------------------

contracts.fill(entryLinks, OWNER, (reader) => linksOfEntries(reader));
contracts.on(entryChanging, OWNER, (tx, change) => assertLinksHold(tx, change));
contracts.on(inflowDeleting, OWNER, (tx, { inflowId, actor }) => assertCanDeleteInflow(tx, inflowId, actor));

// --- who may, and what the History calls the rows of the bridge's tables ------------------------------

contracts.declare(permissionRules, OWNER, {
  key: "canChangeInflows",
  // the treasury also adds and deletes the inflows of CASH FLOW (the admins and the sponsors do it without this)
  rule: (user) => user.role === "pm" && user.flags.includes("treasury"),
});

// TO PAY is for everybody who keeps the budget (admins and users), not only for who pays: they see what is still to pay and group the
// lines bought together into orders (docs/registro-di-cassa.md, section 5.3); paying stays the treasury's (canManageCash)
contracts.declare(permissionRules, OWNER, {
  key: "canSeeToPay",
  rule: (user) => user.role === "admin" || user.role === "pm",
});
contracts.declare(permissionRules, OWNER, {
  key: "canGroupOrders",
  rule: (user) => user.role === "admin" || user.role === "pm",
});

contracts.declare(auditLabels, OWNER, {
  inflow_receipt: (row) => `inflow ${String(row.inflow_id ?? "")} received by movement ${String(row.entry_id ?? "")}`,
  category_voce: (row) => `Voce ${String(row.voce_id ?? "")} for category ${String(row.category_id ?? "")}`,
  purchase_order: (row) => `order ${auditText(row, "name")}`,
  order_line: (row) => `line ${String(row.line_id ?? "")} in order ${String(row.order_id ?? "")}`,
});

// what the team still has to pay of a purchase: the states of TO PAY and of the STATE of a line (docs/etichette.md)
contracts.declare(labelKinds, OWNER, {
  kind: "payment",
  title: "The payment of a purchase",
  fixed: [
    { key: "planned", name: "Planned", color: "grey" },
    { key: "due", name: "To pay", color: "amber" },
    { key: "partial", name: "Part paid", color: "sky" },
    { key: "paid", name: "Paid", color: "green" },
    { key: "over", name: "Overpaid", color: "red" },
  ],
});

// what joins it to its modules and goes off with either of them (Settings › App › Modules says it under each)
contracts.declare(bridgeInfo, OWNER, {
  key: OWNER,
  needs: ["treasury", "budget"],
  hides: "TO PAY, the inflows received in the register, the payments tied to budget lines and ADMINISTRATION",
});

// how Ctrl+Z puts back the rows of the bridge (docs/accesso-e-storico.md, §8.5)
contracts.declare(undoRules, OWNER, treasuryBudgetUndo);
