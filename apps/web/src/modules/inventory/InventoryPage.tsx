import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { inventoryApi } from "./api";
import type { ItemType, TypeParam } from "./types";
import { AreaTypeFields, useAreaTypeFilter } from "./AreaTypeFilter";
import { HazardChecks } from "./HazardPills";
import { InventoryTable } from "./InventoryTable";
import { PriceSelector } from "./PriceSelector";
import { ReceiveForm } from "./ReceiveForm";
import { SearchSelect } from "../../core/SearchSelect";
import { useLabels } from "../../platform/labels";
import { placeChoices } from "./places";
import { Button } from "../../core/Button";
import { Card, Cards, Field, MoneyCard, PageHeader, Panel } from "../../core/ui";
import { useMe } from "../../platform/auth";
import { HAZARDS, useInventoryLookups } from "./inventory";
import { parseNumber } from "./params";
import { usePrice } from "./price";
import { SCREEN, useMaxWidth } from "../../core/screen";
import { useFullScreen } from "../../core/FullScreen";
import { useExportBlock, useProvideExportFormats } from "../../core/ExportBlocks";
import { fileBase, saveFile } from "../../core/export/files";
import { todayIso } from "../../core/today";
import { typeSheets } from "./typeSheets";
import type { Collected } from "../../core/export/types";

/** INVENTORY: everything the team keeps, how much of it, where, and what it is worth. */
export function InventoryPage() {
  const canEdit = useMe().permissions.canManageInventory;
  const [price, setPrice] = usePrice();
  const lookups = useInventoryLookups();
  const labels = useLabels();
  // a search can come with the address (from HOME)
  const [search, setSearch] = useState(useSearchParams()[0].get("search") ?? "");
  const [origin, setOrigin] = useState("");
  const [location, setLocation] = useState("");
  const [hazards, setHazards] = useState({ flammable: false, toxic: false, carcinogenic: false });
  /** What is typed in the filters of the parameters, by the name the API takes (`p12`, `p12min`, `p12max`). */
  const [params, setParams] = useState<Record<string, string>>({});
  // the filters of one type mean nothing for another: they start again when the type changes
  const areaType = useAreaTypeFilter(lookups, () => setParams({}));
  const { areaCode, areas, type } = areaType;
  // the search, the area, the type and the place are always in sight; the rest (kind, hazards, the parameters of the type, the prices)
  // is behind «More filters», which says how many of them are on. On a phone every filter but the search is behind «Filters».
  const phone = useMaxWidth(SCREEN.phone);
  const fullScreen = useFullScreen();
  const [filtersShown, setFiltersShown] = useState(false);
  const [moreShown, setMoreShown] = useState(false);
  const showFilters = !phone || filtersShown;
  const showMore = phone ? filtersShown : moreShown;

  const paramQuery = paramFilterQuery(type, params);

  const filters = {
    search: search.trim() || undefined, origin: origin || undefined, location: location || undefined,
    area: areaCode || undefined, type: type ? String(type.id) : undefined, ...paramQuery.query,
    // each one ticked narrows the list to the items that are so
    ...(type?.hazards === false ? {} : Object.fromEntries(HAZARDS.filter((h) => hazards[h.key]).map((h) => [h.key, "true"]))),
  };
  const filtersOn = Object.keys(filters).filter((key) => key !== "search" && filters[key as keyof typeof filters] !== undefined).length;
  const moreOn = Object.keys(filters).filter((key) => !["search", "area", "type", "location"].includes(key) && filters[key as keyof typeof filters] !== undefined).length;
  const items = useQuery({ queryKey: ["inventory-items", price, filters], queryFn: () => inventoryApi.inventoryItems(price, filters) });
  const everything = useQuery({ queryKey: ["inventory-items", price, {}], queryFn: () => inventoryApi.inventoryItems(price) });

  const rows = items.data ?? [];
  const value = rows.reduce((sum, r) => sum + (r.valueCents ?? 0), 0);
  const sheets = typeSheets(rows, lookups?.types ?? [], areas);
  // the Download offers every type of what the filters show, one sheet each, and every item there is, whatever the filters
  useProvideExportFormats([
    {
      id: "xlsx-every-type",
      label: "Excel, every item by type",
      run: async () => {
        const blob = await (await import("../../core/export/xlsx")).makeXlsx("INVENTORY", typeSheets(everything.data ?? [], lookups?.types ?? [], areas));
        saveFile(blob, `${fileBase("INVENTORY by type", todayIso())}.xlsx`);
      },
    },
  ]);

  return (
    <>
      <PageHeader
        title="INVENTORY"
        description="What the team keeps: how much, where, what it cost and what it is for. Goods bought with the budget are added from PENDING when they arrive."
        add={
          canEdit && lookups
            ? {
                label: "Add goods",
                draftKey: "receive:item:none",
                form: (close) =>
                  everything.data && (
                    <Panel title="Add goods that were not in the budget">
                      <ReceiveForm items={everything.data} lookups={lookups} onDone={close} onCancel={close} />
                    </Panel>
                  ),
              }
            : undefined
        }
      />

      <Cards>
        <Card caption="Items shown">{rows.length}</Card>
        <MoneyCard caption="Value on the shelf" cents={value} />
      </Cards>

      <Panel>
        {/* the filters and the list can fill the window (core/FullScreen.tsx) */}
        <div className={`stack tight ${fullScreen.className}`.trim()}>
          <div className="filters">
            <div className="inline-form" role="search" aria-label="Find in the inventory">
              <div className="search-row">
                <Field label="Search" htmlFor="inventory-search" className="grow">
                  <input id="inventory-search" className="input small" maxLength={200} placeholder="Name, code, what it is for…" value={search} onChange={(e) => setSearch(e.target.value)} />
                </Field>
                {phone && (
                  <Button small variant="ghost" aria-expanded={filtersShown} onClick={() => setFiltersShown(!filtersShown)}>
                    {filtersShown ? "Close" : `Filters${filtersOn > 0 ? ` (${filtersOn})` : ""}`}
                  </Button>
                )}
              </div>
              {showFilters && (
                <>
                  <AreaTypeFields filter={areaType} idPrefix="inventory" />
                  <Field label="Where" htmlFor="inventory-location">
                    <SearchSelect id="inventory-location" value={location} onChange={setLocation} choices={[{ value: "", label: "Anywhere" }, ...placeChoices(labels, lookups?.locations ?? [])]} />
                  </Field>
                </>
              )}
              {!phone && (
                <Button small variant="ghost" aria-expanded={moreShown} onClick={() => setMoreShown(!moreShown)}>
                  {moreShown ? "Fewer filters" : `More filters${moreOn > 0 ? ` (${moreOn})` : ""}`}
                </Button>
              )}
            </div>
            {showMore && (
              <div className="filters-more">
                <section className="filter-group" aria-label="What kind">
                  <div className="inline-form">
                    <Field label="Kind" htmlFor="inventory-origin">
                      <SearchSelect id="inventory-origin" value={origin} onChange={setOrigin} choices={[{ value: "", label: "Bought and made" }, { value: "bought", label: "Bought" }, ...labels.fixed("origin")]} />
                    </Field>
                    {type?.hazards !== false && <HazardChecks value={hazards} onChange={(key, checked) => setHazards({ ...hazards, [key]: checked })} />}
                  </div>
                </section>
                {type && type.params.length > 0 && (
                  <section className="filter-group" aria-label={`What is written about each ${type.name}`}>
                    <div className="filter-title">{type.path}</div>
                    <div className="inline-form">
                      {type.params.map((param) => (
                        <ParamFilter key={param.id} param={param} params={params} errors={paramQuery.errors} onChange={(key, text) => setParams({ ...params, [key]: text })} />
                      ))}
                    </div>
                    {type.params.some((p) => p.kind === "number" && p.prefixes) && <span className="hint">Numbers take k, M, m, µ, n, p: 4.7k, 4k7, 100n.</span>}
                  </section>
                )}
                <section className="filter-group" aria-label="Which price">
                  <div className="filter-title">Prices</div>
                  <PriceSelector value={price} onChange={setPrice} date />
                </section>
              </div>
            )}
          </div>

          {sheets.map((sheet) => <TypeSheet key={sheet.title} title={sheet.title} sheet={sheet.collected} />)}
          <InventoryTable items={items.data} types={lookups?.types ?? []} areas={areas} type={type} fullScreen={fullScreen} />
        </div>
      </Panel>
    </>
  );
}

/**
 * The filters of the parameters as the API takes them. A number that cannot be read is not sent
 * (the list is not narrowed by a typo) and its box says so.
 */
function paramFilterQuery(type: ItemType | undefined, typed: Record<string, string>) {
  const query: Record<string, string> = {};
  const errors = new Set<string>();
  for (const param of type?.params ?? []) {
    for (const key of param.kind === "number" ? [`p${param.id}min`, `p${param.id}max`] : [`p${param.id}`]) {
      const text = typed[key]?.trim() ?? "";
      if (text === "") continue;
      const value = param.kind === "number" ? parseNumber(text, param) : text;
      if (value === null) errors.add(key);
      else query[key] = value;
    }
  }
  return { query, errors };
}

/** The filter of one parameter: from–to for a number, a choice for a list or a yes/no, a piece of text for a text. */
function ParamFilter({ param, params, errors, onChange }: {
  param: TypeParam;
  params: Record<string, string>;
  errors: Set<string>;
  onChange: (key: string, text: string) => void;
}) {
  const id = `inventory-p${param.id}`;
  const box = (key: string, label: string) => (
    <input id={key === `p${param.id}max` ? `${id}-max` : id} className={`input small${errors.has(key) ? " error" : ""}`} aria-label={label} maxLength={40}
      value={params[key] ?? ""} onChange={(e) => onChange(key, e.target.value)} />
  );
  if (param.kind === "number") {
    return (
      <Field label={`${param.name}${param.unit ? ` (${param.unit})` : ""}: from – to`} htmlFor={id}>
        <div className="range">
          {box(`p${param.id}min`, `${param.name} from`)}
          <span className="muted">–</span>
          {box(`p${param.id}max`, `${param.name} to`)}
        </div>
      </Field>
    );
  }
  const choices = param.kind === "yesno" ? [["yes", "Yes"], ["no", "No"]] : param.kind === "list" ? param.choices.map((c) => [c, c]) : null;
  return (
    <Field label={param.name} htmlFor={id}>
      {choices ? (
        <SearchSelect id={id} className="input small" value={String(params[`p${param.id}`] ?? "")} onChange={(picked) => onChange(`p${param.id}`, picked)} choices={[{ value: "", label: "Any" }, ...choices.map(([value, label]) => ({ value: String(value), label: label ?? String(value) }))]} />
      ) : (
        box(`p${param.id}`, param.name)
      )}
    </Field>
  );
}

/** A type of what the list shows, as a block of the Download: a sheet of its own in the Excel file. */
function TypeSheet({ title, sheet }: { title: string; sheet: Collected }) {
  useExportBlock({ title: `By type: ${title}`, kind: "table", element: () => null, collect: () => sheet });
  return null;
}
