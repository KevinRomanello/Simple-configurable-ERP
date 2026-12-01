import { useQuery } from "@tanstack/react-query";
import { treasuryApi } from "./api";
import type { CashAccount, CashAccountItem } from "./types";
import type { Choice } from "../../core/SearchSelect";
import { useLabels } from "../../platform/labels";

// The accounts of the register (docs/registro-di-cassa.md, §4.1): a list of Settings, read from the server. A movement holds the key of its
// account; the name, the order, whether it counts in the total and whether it is closed can change.

/** The accounts in the order of Settings (empty while they are read). */
export function useAccounts(): CashAccountItem[] {
  return useQuery({ queryKey: ["cash-accounts"], queryFn: treasuryApi.cashAccounts }).data ?? [];
}

/** The account a new movement starts on: the one of the newest movement of the same kind, if it is open, else the first open one. */
export function proposedAccount(accounts: CashAccountItem[], direction: "in" | "out"): CashAccount {
  const open = accounts.filter((a) => !a.closed);
  return (open.find((a) => (direction === "in" ? a.lastIn : a.lastOut)) ?? open[0])?.key ?? "";
}

/**
 * The accounts a movement of a kind can go on, with their colours, and the one it starts on. A closed account is not offered, except `kept`:
 * the account a movement is on already, which it can stay on.
 */
export function useAccountChoices(direction: "in" | "out", kept?: CashAccount): { choices: Choice[]; proposed: CashAccount } {
  const labels = useLabels();
  const accounts = useAccounts();
  return {
    choices: accounts.filter((a) => !a.closed || a.key === kept).map((a) => labels.choice("account", a.key, a.name)),
    proposed: proposedAccount(accounts, direction),
  };
}

/** «Totale (cassa + banca)»: the accounts that count in it, named when they are three at most. */
export function totalLabel(accounts: { name: string; inTotal: boolean }[]): string {
  const counted = accounts.filter((a) => a.inTotal).map((a) => a.name.toLowerCase());
  return counted.length > 0 && counted.length <= 3 ? `Totale (${counted.join(" + ")})` : "Totale";
}
