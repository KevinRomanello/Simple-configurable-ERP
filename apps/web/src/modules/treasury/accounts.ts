import type { CashAccount } from "./types";
import { useLabels } from "../../platform/labels";

/** The accounts of the register, in the order of the sheet. */
export const ACCOUNTS: CashAccount[] = ["cash", "bank", "paypal"];

/** The same, with the names an admin may have changed (docs/etichette.md). */
export function useAccounts(): { value: CashAccount; label: string }[] {
  const labels = useLabels();
  return ACCOUNTS.map((value) => ({ value, label: labels.of("account", value)?.name ?? "" }));
}
