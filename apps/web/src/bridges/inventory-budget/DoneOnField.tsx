import { useQuery } from "@tanstack/react-query";
import { inventoryBudgetApi } from "./api";
import { inventoryItems, usePrice } from "../../modules/inventory/public";
import { SearchSelect } from "../../core/SearchSelect";
import { Field } from "../../core/ui";

/** The item of the inventory a line of the budget was done on: the one of the line until another is picked. It shows in the history of the item. */
export function DoneOnField({ id, lineId, value, onChange }: { id: string; lineId: number | null; value: string | undefined; onChange: (itemId: string) => void }) {
  const [price] = usePrice();
  const items = useQuery({ queryKey: ["inventory-items", price, {}], queryFn: () => inventoryItems(price) });
  const saved = useQuery({ queryKey: ["line-item", lineId], queryFn: () => inventoryBudgetApi.itemOfLine(lineId!), enabled: lineId !== null });
  return (
    <Field label="Done on (optional)" htmlFor={id}>
      <SearchSelect
        id={id}
        value={value ?? String(saved.data?.itemId ?? "")}
        onChange={onChange}
        choices={[{ value: "", label: "—" }, ...(items.data ?? []).map((i) => ({ value: String(i.id), label: [i.name, i.brand, i.model].filter(Boolean).join(" · ") }))]}
      />
    </Field>
  );
}
