import { useQuery } from "@tanstack/react-query";
import { treasuryBudgetApi } from "./api";
import { money } from "../../core/format";
import { HomeTodo } from "../../platform/home";

/** The purchases the team has not paid yet. */
export function LinesToPay() {
  const toPay = useQuery({ queryKey: ["to-pay", false], queryFn: () => treasuryBudgetApi.toPay(false) });
  const rows = toPay.data?.rows ?? [];
  return <HomeTodo count={rows.length} label={rows.length === 1 ? "purchase to pay" : "purchases to pay"} detail={money(rows.reduce((sum, r) => sum + r.dueCents, 0))} to="/to-pay" />;
}

/** The payments of the register that pay no line of the budget. */
export function PaymentsToTie() {
  const toLink = useQuery({ queryKey: ["to-link"], queryFn: treasuryBudgetApi.toLink });
  const count = toLink.data?.length ?? 0;
  return <HomeTodo count={count} label={count === 1 ? "payment to tie to a line" : "payments to tie to a line"} to="/to-pay?list=tie" />;
}
