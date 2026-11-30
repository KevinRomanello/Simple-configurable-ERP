import type { QueryClient } from "@tanstack/react-query";
import { inventoryApi } from "./api";
import { readPrice } from "./price";
import type { Found } from "../../platform/manifest";
import { FOUND_LIMIT } from "../../platform/findMatches";

/** The items and the components of the inventory the server finds with this text (their price does not matter here). */
export async function findItems(text: string, queryClient: QueryClient): Promise<Found[]> {
  const price = readPrice(new URLSearchParams());
  const filters = { search: text };
  const items = await queryClient.fetchQuery({ queryKey: ["inventory-items", price, filters], queryFn: () => inventoryApi.inventoryItems(price, filters), staleTime: 60_000 });
  return items.slice(0, FOUND_LIMIT).map((item) => ({
    key: `item-${item.id}`,
    label: item.name,
    detail: [item.code, item.places.join(", ")].filter(Boolean).join(" · "),
    to: `/inventory/items/${item.id}`,
  }));
}
