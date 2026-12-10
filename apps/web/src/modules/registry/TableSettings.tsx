import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import { registry, type RegTable } from "./api";
import { Loading, Message, PageHeader, Tabs } from "../../core/ui";
import { ManagePanels, SITE_TABS, TABS, type ManageTab } from "./ManagePanels";

/**
 * The settings of a table, a page of their own like Settings (docs/anagrafiche.md, §11): a tab for its fields, views,
 * forms, rules, webhooks, the import and the table itself, each with its address. `?view=` says the view the Views tab changes.
 */
export function TableSettingsPage() {
  const params = useParams();
  const tableId = Number(params.table);
  const table = useQuery({ queryKey: ["registry-table", tableId], queryFn: () => registry.table(tableId) });
  if (table.error) return <Message>{table.error.message}</Message>;
  if (!table.data) return <Loading />;
  return <SettingsView table={table.data} tab={params.tab as ManageTab | undefined} />;
}

function SettingsView({ table, tab }: { table: RegTable; tab: ManageTab | undefined }) {
  const [params] = useSearchParams();
  const tabs = table.fixed ? TABS.filter((t) => SITE_TABS.includes(t.value)) : TABS;
  const chosen = tabs.find((t) => t.value === tab)?.value ?? "fields";
  const views = table.views.filter((v) => v.type !== "form");
  const view = views.find((v) => String(v.id) === params.get("view")) ?? views[0];
  const search = view ? `?view=${view.id}` : "";
  if (table.level !== "manage") return <Message>Only who manages {table.name} changes its settings.</Message>;
  return (
    <div className="stack">
      <PageHeader
        title={`${table.icon ? `${table.icon} ` : ""}${table.name} › Settings`}
        description="Its fields, views, forms, who sees what, webhooks, the import, and the table itself."
        tabs={<Tabs label={`Settings of ${table.name}`} tabs={tabs.map((t) => ({ key: t.value, label: t.label, to: `/registry/${table.id}/settings/${t.value}${search}` }))} />}
        actions={<Link className="btn ghost" to={`/registry/${table.id}${search}`}><FontAwesomeIcon icon={faArrowLeft} /> Back to the table</Link>}
      />
      <ManagePanels table={table} view={view} tab={chosen} />
    </div>
  );
}
