import { useQuery } from "@tanstack/react-query";
import { inventoryBudgetApi } from "./api";
import { HomeTodo } from "../../platform/home";

/** What was bought and has not fully arrived. */
export function PurchasesToReceive() {
  const pending = useQuery({ queryKey: ["inventory-pending"], queryFn: inventoryBudgetApi.pending });
  const rows = pending.data ?? [];
  const oldest = Math.max(0, ...rows.map((r) => r.daysWaiting ?? 0));
  return (
    <HomeTodo count={rows.length} label={rows.length === 1 ? "purchase to receive" : "purchases to receive"} detail={oldest > 0 ? `the oldest waits ${oldest} ${oldest === 1 ? "day" : "days"}` : undefined} to="/inventory/pending" />
  );
}
