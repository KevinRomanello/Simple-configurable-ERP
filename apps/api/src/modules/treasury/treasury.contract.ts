import { contracts } from "../../core/contracts";
import { auditLabels, auditText, labelKinds, moduleInfo, permissionRules, undoRules, userFlags } from "../../platform/platform.public";
import { treasuryUndo } from "./treasury.undo";

// What the register of the team's money gives the core: the Treasury box of a person and the names the History gives its rows. It is read when the server starts (wiring.ts).

contracts.declare(auditLabels, "treasury", {
  cash_entry: (row) => auditText(row, "description"),
  cash_opening: (row) => `${auditText(row, "account")} on 1 January ${String(row.year ?? "")}`,
  cash_year: (row) => `year ${String(row.year ?? "")}`,
});

contracts.declare(userFlags, "treasury", {
  key: "treasury",
  label: "Treasury",
  explanation: "Keeps the money of the team: the register, and the BANK and the inflows of CASH FLOW",
  roles: ["pm"],
});

contracts.declare(permissionRules, "treasury", {
  key: "canManageCash",
  // the money of the team (the register, the BANK and the inflows of CASH FLOW): the admins and the project managers with the treasury box
  rule: (user) => user.role === "admin" || (user.role === "pm" && user.flags.includes("treasury")),
});

// the values of the register the site shows as labels (docs/etichette.md): a movement holds the id of its Voce and of its method
contracts.declare(labelKinds, "treasury", { kind: "voce", title: "Voci" });
contracts.declare(labelKinds, "treasury", { kind: "cash-method", title: "Payment methods" });
contracts.declare(labelKinds, "treasury", {
  kind: "account",
  title: "The accounts",
  fixed: [
    { key: "cash", name: "CASSA", color: "green" },
    { key: "bank", name: "BANCA", color: "blue" },
    { key: "paypal", name: "PAYPAL", color: "violet" },
  ],
});

// how the treasury presents itself: its switch in Settings › App › Modules and its addresses, /api/treasury/…
contracts.declare(moduleInfo, "treasury", {
  key: "treasury",
  order: 20,
  label: "Treasury",
  description: "The register of the team's money (Cassa, Banca, Paypal), its import from the Excel file of the treasury, and the financial statement.",
});

// how Ctrl+Z puts back the rows of the register (docs/accesso-e-storico.md, §8.5)
contracts.declare(undoRules, "treasury", treasuryUndo);
