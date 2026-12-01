import { asc } from "drizzle-orm";
import { contracts, type Db } from "../../core/contracts";
import { cashCategory, cashMethod } from "../../db/schema/treasury";
import { can, fixedTables } from "../../platform/platform.public";
import { loadAccounts } from "./accounts.service";
import { allMovements } from "./cash.service";

// What the treasury publishes (docs/registry-tabelle-fisse.md): the movements of the register, as CASH REGISTER shows them.

const voci = (db: Db) => db.select({ id: cashCategory.id, name: cashCategory.name }).from(cashCategory).orderBy(asc(cashCategory.position), asc(cashCategory.id));
const methods = (db: Db) => db.select({ id: cashMethod.id, name: cashMethod.name }).from(cashMethod).orderBy(asc(cashMethod.position), asc(cashMethod.id));

/** The entries of a list as choices: the labels call them by their id. */
const asChoices = (list: { id: number; name: string }[]) => list.map((e) => ({ name: e.name, ref: String(e.id) }));
const nameOf = (list: { id: number; name: string }[], id: number | null) => list.find((e) => e.id === id)?.name ?? null;

contracts.declare(fixedTables, "treasury", {
  key: "cash-entry",
  section: "Treasury",
  name: "Movements",
  description: "The movements of the team's money, as CASH REGISTER shows them.",
  title: "description",
  page: "/register",
  canRead: (user) => can(user, "canManageCash"),
  canManage: (user) => can(user, "canManageCash"),
  columns: [
    { key: "on", name: "Data", kind: "date" },
    { key: "description", name: "Descrizione", kind: "text" },
    { key: "voce", name: "Voce", kind: "choice", label: "voce", choices: async (db) => asChoices(await voci(db)) },
    { key: "method", name: "Metodo di pagamento", kind: "choice", label: "cash-method", choices: async (db) => asChoices(await methods(db)) },
    { key: "account", name: "Conto", kind: "choice", label: "account", choices: async (db) => (await loadAccounts(db)).map((a) => ({ name: a.name, ref: a.key })) },
    { key: "amount", name: "Importo", kind: "money", description: "Money in is above zero, money out below." },
    { key: "invoice", name: "Check fattura", kind: "checkbox" },
    { key: "sponsorship", name: "Sponsorship", kind: "checkbox" },
    { key: "balance", name: "Progressivo del conto", kind: "money", description: "What the account of the movement holds after it." },
    { key: "total", name: "Progressivo", kind: "money", description: "What the accounts that count in the total hold after the movement." },
    { key: "inflow", name: "Inflow received", kind: "text" },
    { key: "lines", name: "Lines paid", kind: "text" },
  ],
  rows: async (db) => {
    const [movements, categories, ways, accounts] = await Promise.all([allMovements(), voci(db), methods(db), loadAccounts(db)]);
    return movements.map((m) => ({
      id: m.id,
      values: {
        on: m.on,
        description: m.description,
        voce: nameOf(categories, m.categoryId),
        method: nameOf(ways, m.methodId),
        account: accounts.find((a) => a.key === m.account)?.name ?? m.account,
        amount: m.cents,
        invoice: m.invoiceChecked,
        sponsorship: m.sponsorship,
        balance: m.balances[m.account] ?? 0,
        total: m.total,
        inflow: m.inflow?.sourceName ?? null,
        lines: m.lines.map((l) => l.item).join(", "),
      },
    }));
  },
});
