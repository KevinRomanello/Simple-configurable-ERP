import { faClone, faCopy, faPen, faPlus, faStar, faTrash } from "@fortawesome/free-solid-svg-icons";
import type { AccessLevel, AccessRule, BarcodeFormat, ColorRule, DurationFormat, FieldOptions, FieldType, RollupFn } from "@erp/registry";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useSearchParams } from "react-router";
import { registry, type RegField, type RegTable, type RegView, type Webhook, type WebhookOptions } from "./api";
import { Button, IconButton } from "../../core/Button";
import { Chips } from "../../core/Chips";
import { DraftNote } from "../../core/DraftNote";
import { DataTable, Field, FormPanel, Panel, RowAction, Table, TableScroll, Tabs, type Column } from "../../core/ui";
import { useMe } from "../../platform/auth";
import { useLabels } from "../../platform/labels";
import { paletteColor } from "../../core/palette";
import { Swatches } from "../../core/Swatches";
import { Tag } from "../../core/Tag";
import { canBeName, COMPUTED, FIELD_TYPE_LABELS, groupLevels, NEW_FIELD_TYPES } from "./registry";
import { csvRows, fromHeader, mappedCsv, sheetsOf } from "./registrySheet";
import { useAction } from "../../core/useAction";
import { fieldSetter, useDraft, useRemembered } from "../../core/useDraft";
import { FormsTab } from "./FormBuilder";
import { FieldsChooser, FilterEditor } from "./ViewTools";
import { SearchSelect } from "../../core/SearchSelect";

export type ManageTab = "fields" | "views" | "forms" | "access" | "webhooks" | "import" | "table";

export const TABS: { value: ManageTab; label: string }[] = [
  { value: "fields", label: "Fields" },
  { value: "views", label: "Views" },
  { value: "forms", label: "Forms" },
  { value: "access", label: "Access" },
  { value: "webhooks", label: "Webhooks" },
  { value: "import", label: "Import" },
  { value: "table", label: "Table" },
];

/** What can be changed of a table of the site: the names of its columns, its views, its own name. */
export const SITE_TABS: ManageTab[] = ["fields", "views", "table"];

/** What who manages a table can change of it (docs/anagrafiche.md, §3–§10). */
export function ManagePanels({ table, view, tab }: { table: RegTable; view: RegView | undefined; tab: ManageTab }) {
  return (
    <div className="stack tight">
      {tab === "fields" && <FieldsTab table={table} />}
      {tab === "views" && <ViewsTab table={table} view={view} />}
      {tab === "forms" && <FormsTab table={table} />}
      {tab === "access" && <AccessTab key={JSON.stringify(table.access ?? [])} table={table} />}
      {tab === "webhooks" && <WebhooksTab table={table} />}
      {tab === "import" && <ImportTab table={table} />}
      {tab === "table" && <TableTab key={JSON.stringify([table.name, table.section, table.icon, table.description])} table={table} />}
    </div>
  );
}

// --- fields -------------------------------------------------------------------------------------

function FieldsTab({ table }: { table: RegTable }) {
  const act = useAction();
  // the field being changed (its id, or «new»), remembered with its form: coming back to the page it is open with what was written
  const [editing, setEditing] = useRemembered<number | "new" | null>(`registry:fields:${table.id}:editing`, null, (id) => (id === null ? null : `registry:field:${table.id}:${id}`));
  const columns: Column<RegField>[] = [
    {
      key: "name",
      header: "NAME",
      cell: (f) => (
        <>
          {f.id === table.primaryFieldId && <span className="pill teal" title="Names the records">name</span>} {f.name}
          {f.description && <div className="hint">{f.description}</div>}
        </>
      ),
    },
    { key: "type", header: "TYPE", cell: (f) => <>{FIELD_TYPE_LABELS[f.type]}{f.type === "formula" && <div className="hint mono">{f.options.expression}</div>}</> },
    { key: "rules", header: "RULES", cell: (f) => [f.required && "required", f.unique && "unique"].filter(Boolean).join(", ") },
    {
      // the field that names the records: one for the table, and only a field with one value that reads as a name can be it
      key: "name",
      header: "RECORD NAME",
      className: "name-column",
      cell: (f) =>
        f.id === table.primaryFieldId ? (
          <IconButton icon={faStar} label="This field is the name of the records" className="name-star on" aria-pressed onClick={() => {}} />
        ) : (
          <IconButton
            icon={faStar}
            label={`Name the records by ${f.name}`}
            className="name-star"
            absent={!canBeName(f.type) || table.fixed}
            onClick={() =>
              window.confirm(`Name the records of ${table.name} by «${f.name}»?\n\nLinks from other tables, titles, cards and lists will show this value for each record. You can go back by choosing the star of the field that was the name.`) &&
              act(() => registry.updateTable(table.id, { primaryFieldId: f.id }))
            }
          />
        ),
    },
    {
      key: "actions",
      header: "",
      className: "num nowrap",
      cell: (f) => (
        <>
          <IconButton icon={faPen} label={`Change ${f.name}`} onClick={() => setEditing(f.id)} />
          <IconButton icon={faClone} label={`Duplicate ${f.name}`} absent={table.fixed || ["link", "uuid"].includes(f.type)} onClick={() => act(() => registry.duplicateField(f.id))} />
          <IconButton icon={faTrash} label={`Delete ${f.name}`} danger absent={table.fixed} onClick={() => window.confirm(`Delete ${f.name} and all its values?`) && act(() => registry.deleteField(f.id))} />
        </>
      ),
    },
  ];
  return (
    <Panel
      title="Fields"
      help={<>
        The <FontAwesomeIcon icon={faStar} /> marks the field that is the <strong>name of the records</strong>: its value is what a link from another table, the title of a record, a card or a list shows for each one. There is one for the table and you can change it
        whenever you like (the values do not change); a text, a number, a date, a choice or a formula can be it.
      </>}
      actions={!table.fixed && <Button small icon={faPlus} onClick={() => setEditing("new")}>Add a field</Button>}
    >
      {editing === "new" && (
        <RowAction loose eyebrow="New field" title={`In ${table.name}`} onClose={() => setEditing(null)}>
          <FieldForm table={table} field={null} onDone={() => setEditing(null)} />
        </RowAction>
      )}
      {/* the order is the handle of the row, as in every list (docs/stile-interfaccia.md, point 22) */}
      <DataTable
        title="Fields"
        columns={columns}
        rows={table.fields}
        rowKey={(f) => f.id}
        rowClass={(f) => (editing === f.id ? "row-selected" : undefined)}
        expand={(f, colSpan) =>
          editing === f.id && (
            <RowAction colSpan={colSpan} eyebrow="Change field" title={f.name} context={[["Type", f.type]]} onClose={() => setEditing(null)}>
              {table.fixed ? <SiteFieldForm table={table} field={f} onDone={() => setEditing(null)} /> : <FieldForm table={table} field={f} onDone={() => setEditing(null)} />}
            </RowAction>
          )
        }
        phone="scroll"
        listed={false}
        reorder={{ label: (f) => f.name, onOrder: (ids) => act(() => registry.orderFields(table.id, ids)) }}
      />
    </Panel>
  );
}

/** A column of a table of the site: what it is called and what it says it is for; the rest is the site's. */
function SiteFieldForm({ table, field, onDone }: { table: RegTable; field: RegField; onDone: () => void }) {
  const act = useAction();
  const [initial] = useState({ name: field.name, description: field.description });
  const [form, setForm, saved] = useDraft(`registry:field:${table.id}:${field.id}`, initial, { base: JSON.stringify(initial) });
  const set = fieldSetter(setForm);
  const submit = async () => {
    if (await act(() => registry.updateField(field.id, form))) {
      saved.discard();
      onDone();
    }
  };
  return (
    <FormPanel title={`Change ${field.name}`} submitLabel="Save" canSubmit={form.name.trim() !== ""} onSubmit={submit} onCancel={() => saved.leave(onDone)} layout="stack">
      <DraftNote draft={saved} name={field.name} />
      <div className="form-grid">
        <Field label="Name" htmlFor="site-field-name"><input id="site-field-name" className="input small" value={form.name} autoFocus onChange={(e) => set("name")(e.target.value)} /></Field>
        <Field label="What it is for" htmlFor="site-field-description" className="wide"><input id="site-field-description" className="input small" value={form.description} onChange={(e) => set("description")(e.target.value)} /></Field>
      </div>
    </FormPanel>
  );
}

/** Which records a link offers: all, or the ones of a view of the linked table. */
function LimitView({ tableId, value, onChange }: { tableId: number; value?: number; onChange: (id: number | undefined) => void }) {
  const linked = useQuery({ queryKey: ["registry-table", tableId], queryFn: () => registry.table(tableId) });
  return (
    <Field label="Offers the records of" htmlFor="field-limit">
      <SearchSelect id="field-limit" className="input small" value={String(value ?? "")} onChange={(picked) => onChange(picked ? Number(picked) : undefined)} choices={[{ value: "", label: "All the records" }, ...(linked.data?.views ?? []).filter((v) => v.type !== "form").map((v) => ({ value: String(v.id), label: `The view ${v.name}` }))]} />
    </Field>
  );
}

const ROLLUPS: { value: RollupFn; label: string }[] = [
  { value: "count", label: "How many linked" }, { value: "countValues", label: "How many with a value" }, { value: "countDistinct", label: "How many different values" },
  { value: "sum", label: "Sum" }, { value: "sumDistinct", label: "Sum of the different values" }, { value: "avg", label: "Average" },
  { value: "avgDistinct", label: "Average of the different values" }, { value: "min", label: "Smallest (or first date)" }, { value: "max", label: "Largest (or last date)" },
  { value: "concat", label: "All, as text" },
];

/** The types a default value is for, and the words a default may be besides a value. */
const DEFAULT_TYPES: FieldType[] = ["text", "longtext", "email", "url", "phone", "number", "rating", "checkbox", "date", "datetime", "time", "duration", "select", "multiselect", "geodata", "color", "json", "user"];
const UNIQUE_TYPES: FieldType[] = ["text", "email", "url", "phone", "number", "date", "datetime", "time", "duration", "select", "color", "geodata"];
const DURATION_FORMATS: DurationFormat[] = ["h:mm", "h:mm:ss", "h:mm:ss.s", "h:mm:ss.ss", "h:mm:ss.sss"];
// the kinds of barcode of the engine (BARCODE_FORMATS): the site uses only the types of @erp/registry
const BARCODE_FORMATS: BarcodeFormat[] = ["CODE128", "EAN13", "EAN8", "EAN5", "EAN2", "UPC", "CODE39", "ITF14", "MSI", "pharmacode", "codabar"];

/** What is written in the form of a field. */
interface FieldDraft {
  name: string;
  type: FieldType;
  o: FieldOptions;
  required: boolean;
  unique: boolean;
  description: string;
  inverseName: string;
  inverseMultiple: boolean;
  /** One per line. */
  choices: string;
  /** The colour of each choice, by its name. */
  colors: Record<string, string>;
  button: "webhook" | "url";
}

/** The colour of each choice of a field, beside its name as its label will be (docs/etichette.md): one open at a time. */
function ChoiceColors({ names, colors, onChange }: { names: string[]; colors: Record<string, string>; onChange: (colors: Record<string, string>) => void }) {
  const palette = useLabels().colors;
  const [open, setOpen] = useState<string | null>(null);
  const choose = (name: string, color: string | null) => {
    const { [name]: _, ...others } = colors;
    onChange(color === null ? others : { ...others, [name]: color });
    setOpen(null);
  };
  return (
    <div className="stack tight">
      <div className="chips-inline">
        {names.map((name) => (
          <button key={name} type="button" className="edit-cell fit" aria-expanded={open === name} aria-label={`Change the colour of ${name}`} onClick={() => setOpen(open === name ? null : name)}>
            <Tag color={paletteColor(colors[name])}>{name}</Tag>
          </button>
        ))}
      </div>
      {open !== null && names.includes(open) && <Swatches colors={palette} value={paletteColor(colors[open])} name={open} none="No colour" onChoose={(color) => choose(open, color)} />}
    </div>
  );
}

function FieldForm({ table, field, onDone }: { table: RegTable; field: RegField | null; onDone: () => void }) {
  const act = useAction();
  // what is written is kept while it is typed (docs/stile-interfaccia.md); it starts from the field as it was read
  const [initial] = useState<FieldDraft>(() => ({
    name: field?.name ?? "",
    type: field?.type ?? "text",
    o: field?.options ?? {},
    required: field?.required ?? false,
    unique: field?.unique ?? false,
    description: field?.description ?? "",
    inverseName: "",
    inverseMultiple: true,
    choices: (field?.options.choices ?? []).map((c) => c.name).join("\n"),
    colors: Object.fromEntries((field?.options.choices ?? []).flatMap((c) => (c.color ? [[c.name, c.color]] : []))),
    button: field?.options.url ? "url" : "webhook",
  }));
  const [form, setForm, saved] = useDraft<FieldDraft>(`registry:field:${table.id}:${field?.id ?? "new"}`, initial, { base: JSON.stringify(initial) });
  const { name, type, o, required, unique, description, inverseName, inverseMultiple, choices, colors, button } = form;
  const setOf = fieldSetter(setForm);
  const [setName, setType, setRequired, setUnique, setDescription, setInverseName, setInverseMultiple, setChoices, setColors, setButton] =
    [setOf("name"), setOf("type"), setOf("required"), setOf("unique"), setOf("description"), setOf("inverseName"), setOf("inverseMultiple"), setOf("choices"), setOf("colors"), setOf("button")];
  const tables = useQuery({ queryKey: ["registry-tables"], queryFn: registry.tables });
  const link = table.fields.find((f) => f.id === o.linkFieldId);
  const target = useQuery({ queryKey: ["registry-table", link?.options.tableId], queryFn: () => registry.table(link!.options.tableId!), enabled: link?.options.tableId !== undefined });
  const hooks = useQuery({ queryKey: ["registry-webhooks", table.id], queryFn: () => registry.webhooks(table.id), enabled: type === "button" });
  const set = (change: FieldOptions) => setForm((f) => ({ ...f, o: { ...f.o, ...change } }));
  const choiceNames = choices.split("\n").map((c) => c.trim()).filter(Boolean);
  const num = (text: string) => (text === "" ? undefined : Number(text));

  const submit = async () => {
    const options: FieldOptions = { ...o };
    if (type === "select" || type === "multiselect") options.choices = choiceNames.map((n) => ({ name: n, ...(colors[n] ? { color: colors[n] } : {}) }));
    delete options.inverseId;
    // a default typed as text: lists by commas; nothing means none
    const d = typeof options.default === "string" ? options.default.trim() : options.default;
    options.default = d === "" || d === undefined ? undefined : type === "multiselect" && typeof d === "string" ? d.split(",").map((x) => x.trim()).filter(Boolean) : d;
    if (button === "webhook") delete options.url;
    if (button === "url") delete options.webhookId;
    if (field) {
      if (await act(() => registry.updateField(field.id, { name, type, options, required, unique, description }))) {
        saved.discard();
        onDone();
      }
    } else if (await act(() => registry.createField(table.id, { name, type, options, required, unique, description, ...(type === "link" ? { inverseName: inverseName || undefined, inverseMultiple } : {}) }))) {
      saved.discard();
      onDone();
    }
  };
  const computed = COMPUTED.includes(type);
  return (
    <FormPanel title={field ? `Change ${field.name}` : "New field"} submitLabel={field ? "Save" : "Add field"} canSubmit={name.trim() !== ""} onSubmit={submit} onCancel={() => saved.leave(onDone)} layout="stack">
      <DraftNote draft={saved} name={field?.name} />
      <div className="form-grid">
        <Field label="Name" htmlFor="field-name"><input id="field-name" className="input small" value={name} autoFocus onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Type" htmlFor="field-type">
          <SearchSelect id="field-type" className="input small" value={String(type)} disabled={field !== null && (computed || type === "link" || type === "attachment")} onChange={(picked) => setType(picked as FieldType)} choices={[...NEW_FIELD_TYPES.map((t) => ({ value: String(t), label: FIELD_TYPE_LABELS[t] }))]} />
        </Field>
        <Field label="Help for who fills it in" htmlFor="field-description" className="wide"><input id="field-description" className="input small" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
      {!computed && (
        <div className="checks">
          <label className="checkbox"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} /> Required</label>
          {UNIQUE_TYPES.includes(type) && <label className="checkbox"><input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} /> Unique (no two records with the same value)</label>}
        </div>
      )}
      {DEFAULT_TYPES.includes(type) && !unique && (
        <Field label="Value of a new record" htmlFor="field-default">
          <input
            id="field-default"
            className="input small"
            placeholder={type === "date" || type === "datetime" ? "today" : type === "user" ? "@me" : "none"}
            value={Array.isArray(o.default) ? o.default.join(", ") : o.default === undefined || o.default === null ? "" : String(o.default)}
            onChange={(e) => set({ default: e.target.value })}
          />
          <span className="hint">Used when a new record does not say it. A value, or today, now (date and time), @me (the person writing: a user, or their email).</span>
        </Field>
      )}
      <div className="form-grid">
        {(type === "text" || type === "longtext") && (
          <>
            <Field label="Clean up" htmlFor="field-transform">
              <SearchSelect id="field-transform" className="input small" value={String(o.transform ?? "none")} onChange={(picked) => set({ transform: picked as FieldOptions["transform"] })} choices={[{ value: "none", label: "As written" }, { value: "title", label: "Title Case (names)" }, { value: "lower", label: "lower case" }, { value: "upper", label: "UPPER CASE" }]} />
            </Field>
            <Field label="At most (characters)" htmlFor="field-max"><input id="field-max" className="input small" type="number" value={o.maxLength ?? ""} onChange={(e) => set({ maxLength: num(e.target.value) })} /></Field>
          </>
        )}
        {type === "phone" && <Field label="Prefix when missing" htmlFor="field-prefix"><input id="field-prefix" className="input small" placeholder="+39" value={o.defaultPrefix ?? ""} onChange={(e) => set({ defaultPrefix: e.target.value || undefined })} /></Field>}
        {type === "number" && (
          <>
            <Field label="Decimals" htmlFor="field-precision"><input id="field-precision" className="input small" type="number" min={0} max={6} value={o.precision ?? 0} onChange={(e) => set({ precision: num(e.target.value) })} /></Field>
            <Field label="Shown as" htmlFor="field-format">
              <SearchSelect id="field-format" className="input small" value={String(o.format ?? "plain")} onChange={(picked) => set({ format: picked as FieldOptions["format"] })} choices={[{ value: "plain", label: "Number" }, { value: "currency", label: "Money" }, { value: "percent", label: "Percent" }]} />
            </Field>
            <Field label="Minimum" htmlFor="field-min"><input id="field-min" className="input small" type="number" value={o.min ?? ""} onChange={(e) => set({ min: num(e.target.value) })} /></Field>
            <Field label="Maximum" htmlFor="field-maxn"><input id="field-maxn" className="input small" type="number" value={o.max ?? ""} onChange={(e) => set({ max: num(e.target.value) })} /></Field>
          </>
        )}
        {type === "duration" && (
          <Field label="Written as" htmlFor="field-duration">
            <SearchSelect id="field-duration" className="input small" value={String(o.durationFormat ?? "h:mm")} onChange={(picked) => set({ durationFormat: picked as DurationFormat })} choices={[...DURATION_FORMATS.map((f) => ({ value: String(f), label: f }))]} />
          </Field>
        )}
        {(type === "qrcode" || type === "barcode") && (
          <>
            <Field label="Shows the field" htmlFor="field-code-of">
              <SearchSelect id="field-code-of" className="input small" value={String(o.fieldId ?? "")} onChange={(picked) => set({ fieldId: num(picked) })} choices={[{ value: "", label: "Choose\u2026" }, ...table.fields.filter((f) => f.id !== field?.id && !["qrcode", "barcode", "attachment", "button"].includes(f.type)).map((f) => ({ value: String(f.id), label: f.name }))]} />
            </Field>
            {type === "barcode" && (
              <Field label="Kind" htmlFor="field-code-kind">
                <SearchSelect id="field-code-kind" className="input small" value={String(o.barcodeFormat ?? "CODE128")} onChange={(picked) => set({ barcodeFormat: picked as BarcodeFormat })} choices={[...BARCODE_FORMATS.map((f) => ({ value: String(f), label: f }))]} />
              </Field>
            )}
          </>
        )}
        {type === "user" && <label className="checkbox"><input type="checkbox" checked={o.multiple === true} onChange={(e) => set({ multiple: e.target.checked })} /> More than one person</label>}
        {type === "rating" && <Field label="Stars" htmlFor="field-stars"><input id="field-stars" className="input small" type="number" min={1} max={10} value={o.max ?? 5} onChange={(e) => set({ max: num(e.target.value) })} /></Field>}
        {(type === "select" || type === "multiselect") && (
          <>
            <Field label="Choices, one per line" htmlFor="field-choices" className="wide"><textarea id="field-choices" className="input" rows={5} value={choices} onChange={(e) => setChoices(e.target.value)} /></Field>
            {choiceNames.length > 0 && <Field label="Their colours" className="wide"><ChoiceColors names={choiceNames} colors={colors} onChange={setColors} /></Field>}
          </>
        )}
        {type === "link" && (
          <>
            <Field label="Linked table" htmlFor="field-target">
              <SearchSelect id="field-target" className="input small" value={String(o.tableId ?? "")} disabled={field !== null} onChange={(picked) => set({ tableId: Number(picked) })} choices={[{ value: "", label: "Choose\u2026" }, ...(tables.data ?? []).filter((t) => !t.fixed).map((t) => ({ value: String(t.id), label: t.name }))]} />
            </Field>
            <label className="checkbox"><input type="checkbox" checked={o.multiple !== false} onChange={(e) => set({ multiple: e.target.checked })} /> Many records</label>
            {o.tableId !== undefined && <LimitView tableId={o.tableId} value={o.limitViewId} onChange={(limitViewId) => set({ limitViewId })} />}
            {!field && (
              <>
                <Field label="Name of the other side" htmlFor="field-inverse"><input id="field-inverse" className="input small" placeholder={table.name} value={inverseName} onChange={(e) => setInverseName(e.target.value)} /></Field>
                <label className="checkbox"><input type="checkbox" checked={inverseMultiple} onChange={(e) => setInverseMultiple(e.target.checked)} /> Many on the other side</label>
              </>
            )}
          </>
        )}
        {(type === "lookup" || type === "rollup") && (
          <>
            <Field label="Through the link" htmlFor="field-through">
              <SearchSelect id="field-through" className="input small" value={String(o.linkFieldId ?? "")} onChange={(picked) => set({ linkFieldId: Number(picked), fieldId: undefined })} choices={[{ value: "", label: "Choose\u2026" }, ...table.fields.filter((f) => f.type === "link").map((f) => ({ value: String(f.id), label: f.name }))]} />
            </Field>
            {type === "rollup" && (
              <Field label="Summary" htmlFor="field-fn">
                <SearchSelect id="field-fn" className="input small" value={String(o.fn ?? "count")} onChange={(picked) => set({ fn: picked as RollupFn })} choices={[...ROLLUPS.map((r) => ({ value: r.value, label: r.label }))]} />
              </Field>
            )}
            {(type === "lookup" || (o.fn ?? "count") !== "count") && (
              <Field label="Field of the linked records" htmlFor="field-of">
                <SearchSelect id="field-of" className="input small" value={String(o.fieldId ?? "")} onChange={(picked) => set({ fieldId: Number(picked) })} choices={[{ value: "", label: "Choose\u2026" }, ...(target.data?.fields ?? []).map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
          </>
        )}
        {type === "formula" && (
          <Field label="Formula" htmlFor="field-formula" className="wide">
            <textarea id="field-formula" className="input mono" rows={3} placeholder='CONCAT({Name}, " ", {Surname})' value={o.expression ?? ""} onChange={(e) => set({ expression: e.target.value })} />
            <span className="hint">Fields in braces; the functions of NocoDB: CONCAT, IF, SWITCH, ISBLANK, REGEX_MATCH, TEXTAFTER, ROUND, ROUNDUP, SUM, AVG, TODAY, DATEADD, DATETIME_DIFF, DATETIME_FORMAT, WORKDAY, ARRAYJOIN, JSON_EXTRACT, RECORD_ID… (docs/anagrafiche.md, §5)</span>
          </Field>
        )}
        {type === "attachment" && (
          <>
            <Field label="Accepted types" htmlFor="field-accept"><input id="field-accept" className="input small" placeholder="application/pdf, image/*" value={(o.accept ?? []).join(", ")} onChange={(e) => set({ accept: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></Field>
            <Field label="MB per file" htmlFor="field-mb"><input id="field-mb" className="input small" type="number" value={o.maxSizeMb ?? 10} onChange={(e) => set({ maxSizeMb: num(e.target.value) })} /></Field>
            <Field label="Files at most" htmlFor="field-files"><input id="field-files" className="input small" type="number" value={o.maxFiles ?? 20} onChange={(e) => set({ maxFiles: num(e.target.value) })} /></Field>
          </>
        )}
        {type === "button" && (
          <>
            <Field label="Label" htmlFor="field-label"><input id="field-label" className="input small" value={o.label ?? ""} onChange={(e) => set({ label: e.target.value })} /></Field>
            <Chips label="What it does" value={button} onChange={setButton} options={[{ value: "webhook", label: "Calls a webhook" }, { value: "url", label: "Opens an address" }]} />
            {button === "webhook" ? (
              <Field label="Calls the webhook" htmlFor="field-hook">
                <SearchSelect id="field-hook" className="input small" value={String(o.webhookId ?? "")} onChange={(picked) => set({ webhookId: num(picked) })} choices={[{ value: "", label: "Choose\u2026" }, ...(hooks.data ?? []).map((h) => ({ value: String(h.id), label: h.name }))]} />
              </Field>
            ) : (
              <Field label="Address (a formula)" htmlFor="field-url" className="wide">
                <input id="field-url" className="input small mono" placeholder={'"https://maps.google.com/?q=" & URLENCODE({City})'} value={o.url ?? ""} onChange={(e) => set({ url: e.target.value })} />
              </Field>
            )}
          </>
        )}
      </div>
    </FormPanel>
  );
}

// --- views --------------------------------------------------------------------------------------

type ViewKind = "grid" | "gallery" | "kanban" | "calendar" | "timeline" | "map";
const VIEW_KINDS: { value: ViewKind; label: string }[] = [
  { value: "grid", label: "Grid" },
  { value: "gallery", label: "Gallery (cards with a picture)" },
  { value: "kanban", label: "Kanban (columns by a choice)" },
  { value: "calendar", label: "Calendar (by a date)" },
  { value: "timeline", label: "Timeline (from a date to another)" },
  { value: "map", label: "Map (by coordinates)" },
];
const DATE_TYPES = ["date", "datetime", "created", "modified", "formula", "lookup"];

/** What is written in the form of a new view. */
interface NewViewDraft {
  name: string;
  type: ViewKind;
  by: string;
  until: string;
}

function ViewsTab({ table, view }: { table: RegTable; view: RegView | undefined }) {
  const [adding, setAdding] = useState(false);
  const [, setParams] = useSearchParams();
  const views = table.views.filter((v) => v.type !== "form");
  return (
    <>
      <Panel title="Views" actions={<Button small icon={faPlus} onClick={() => setAdding(true)}>New view</Button>}>
        {adding && (
          <RowAction loose eyebrow="New view" title={`In ${table.name}`} onClose={() => setAdding(false)}>
            <NewView table={table} onDone={() => setAdding(false)} />
          </RowAction>
        )}
        {/* the view to change: tabs, as the cuts of a page (GANTT's EXPECTED and ACTUAL) */}
        <Tabs label="The view to change" value={String(view?.id ?? "")} onChange={(picked) => setParams({ view: picked })} tabs={views.map((v) => ({ key: String(v.id), label: `${v.config.folder ? `${v.config.folder} › ` : ""}${v.name}` }))} />
      </Panel>
      {view && <ViewSettings key={`${view.id}:${JSON.stringify([view.name, view.slug, view.config])}`} table={table} view={view} />}
    </>
  );
}

function NewView({ table, onDone }: { table: RegTable; onDone: () => void }) {
  const act = useAction();
  const [initial] = useState<NewViewDraft>({ name: "", type: "grid", by: "", until: "" });
  const [form, setForm, saved] = useDraft<NewViewDraft>(`registry:new-view:${table.id}`, initial);
  const { name, type, by, until } = form;
  const setOf = fieldSetter(setForm);
  const [setName, setType, setBy, setUntil] = [setOf("name"), setOf("type"), setOf("by"), setOf("until")];
  const dates = table.fields.filter((f) => DATE_TYPES.includes(f.type));
  const choices = table.fields.filter((f) => f.type === "select");
  const pictures = table.fields.filter((f) => f.type === "attachment");
  const add = async () => {
    const config =
      type === "kanban" ? { groupBy: Number(by) }
      : type === "gallery" && by ? { coverField: Number(by) }
      : type === "calendar" || type === "timeline" ? { dateField: Number(by), ...(type === "timeline" && until ? { endDateField: Number(until) } : {}) }
      : type === "map" ? { geoField: Number(by) }
      : {};
    if (await act(() => registry.createView(table.id, { name, type, config }))) {
      saved.discard();
      onDone();
    }
  };
  return (
    <FormPanel title="New view" submitLabel="Add view" layout="stack" canSubmit={name.trim() !== "" && (!["kanban", "calendar", "timeline", "map"].includes(type) || by !== "")} onSubmit={add} onCancel={() => saved.leave(onDone)}>
        <DraftNote draft={saved} />
        <Field label="Name" htmlFor="new-view-name"><input id="new-view-name" className="input small" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Kind" htmlFor="new-view-kind">
          <SearchSelect id="new-view-kind" className="input small" value={String(type)} onChange={(picked) => setForm((f) => ({ ...f, type: picked as ViewKind, by: "" }))} choices={[...VIEW_KINDS.map((k) => ({ value: k.value, label: k.label }))]} />
        </Field>
        {type === "kanban" && (
          <Field label="Columns by" htmlFor="new-view-by">
            <SearchSelect id="new-view-by" className="input small" value={String(by)} onChange={(picked) => setBy(picked)} choices={[{ value: "", label: "Choose a Choice field\u2026" }, ...choices.map((f) => ({ value: String(f.id), label: f.name }))]} />
          </Field>
        )}
        {(type === "calendar" || type === "timeline") && (
          <Field label={type === "calendar" ? "Date" : "From"} htmlFor="new-view-date">
            <SearchSelect id="new-view-date" className="input small" value={String(by)} onChange={(picked) => setBy(picked)} choices={[{ value: "", label: "Choose a date field\u2026" }, ...dates.map((f) => ({ value: String(f.id), label: f.name }))]} />
          </Field>
        )}
        {type === "timeline" && (
          <Field label="To (optional)" htmlFor="new-view-until">
            <SearchSelect id="new-view-until" className="input small" value={String(until)} onChange={(picked) => setUntil(picked)} choices={[{ value: "", label: "One day" }, ...dates.map((f) => ({ value: String(f.id), label: f.name }))]} />
          </Field>
        )}
        {type === "map" && (
          <Field label="Coordinates" htmlFor="new-view-geo">
            <SearchSelect id="new-view-geo" className="input small" value={String(by)} onChange={(picked) => setBy(picked)} choices={[{ value: "", label: "Choose a field of coordinates\u2026" }, ...table.fields.filter((f) => f.type === "geodata").map((f) => ({ value: String(f.id), label: f.name }))]} />
          </Field>
        )}
        {type === "gallery" && (
          <Field label="Picture" htmlFor="new-view-cover">
            <SearchSelect id="new-view-cover" className="input small" value={String(by)} onChange={(picked) => setBy(picked)} choices={[{ value: "", label: "None" }, ...pictures.map((f) => ({ value: String(f.id), label: f.name }))]} />
          </Field>
        )}
    </FormPanel>
  );
}

/** What is written in the settings of a view (not its password). */
interface ViewSettingsDraft {
  name: string;
  config: RegView["config"];
  slug: string;
}

function ViewSettings({ table, view }: { table: RegTable; view: RegView }) {
  const act = useAction();
  // what is written is kept while it is typed (docs/stile-interfaccia.md), except the password; the panel starts over (key) when the view is saved
  const [initial] = useState<ViewSettingsDraft>(() => {
    // the site never has the password: left out, the one the view has stays
    const { hasPassword: _has, sharedPassword: _hash, ...rest } = view.config;
    return { name: view.name, config: rest as RegView["config"], slug: view.slug ?? "" };
  });
  const [form, setForm, saved] = useDraft<ViewSettingsDraft>(`registry:view-settings:${table.id}:${view.id}`, initial, { base: JSON.stringify(initial) });
  const { name, config, slug } = form;
  const setOf = fieldSetter(setForm);
  const [setName, setConfig, setSlug] = [setOf("name"), setOf("config"), setOf("slug")];
  const [password, setPassword] = useState<string | null | undefined>(undefined);
  const save = async () => {
    if (await act(() => registry.updateView(view.id, { name, config: { ...config, ...(password !== undefined ? { sharedPassword: password } : {}) }, slug: config.shared ? slug || null : view.slug }))) saved.discard();
  };
  const publicUrl = view.slug && view.config.shared ? `${window.location.origin}/api/registry/public/views/${view.slug}` : null;
  const choiceFields = table.fields.filter((f) => f.type === "select" || f.type === "multiselect");
  const rules: ColorRule[] = config.colors ?? [];
  const setRule = (i: number, rule: ColorRule | null) => setConfig({ ...config, colors: rule === null ? rules.filter((_, k) => k !== i) : rules.map((r, k) => (k === i ? rule : r)) });
  const locked = view.config.locked === true;
  const kindSettings = view.type === "map" || view.type === "kanban" || view.type === "calendar" || view.type === "timeline";
  return (
    <>
      <Panel
        title={`The view ${view.name}`}
        actions={
          <>
            <IconButton icon={faClone} label="Duplicate the view" onClick={() => act(() => registry.duplicateView(view.id))} />
            <IconButton icon={faTrash} label="Delete the view" danger onClick={() => window.confirm(`Delete the view ${view.name}?`) && act(() => registry.deleteView(view.id))} />
          </>
        }
      >
        <div className="stack tight">
          <DraftNote draft={saved} name={view.name} />
          {locked && <p className="hint">The view is locked: to change it, untick "Locked" and save (in the same save it may change).</p>}
          <div className="form-grid">
            <Field label="Name" htmlFor="view-name"><input id="view-name" className="input small" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Folder" htmlFor="view-folder"><input id="view-folder" className="input small" placeholder="none" value={config.folder ?? ""} onChange={(e) => setConfig({ ...config, folder: e.target.value || undefined })} /></Field>
          </div>
          <Field label="What it is for" htmlFor="view-description"><input id="view-description" className="input small" value={config.description ?? ""} onChange={(e) => setConfig({ ...config, description: e.target.value || undefined })} /></Field>
          <label className="checkbox">
            <input type="checkbox" checked={config.menu === true} onChange={(e) => setConfig({ ...config, menu: e.target.checked || undefined })} />
            In the menu, by its name, as a page of its own
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={config.locked === true} onChange={(e) => setConfig({ ...config, locked: e.target.checked })} />
            Locked: nobody changes its filter, fields and columns until it is unlocked here
          </label>
        </div>
      </Panel>

      {kindSettings && (
        <Panel title={view.type === "kanban" ? "Columns of the board" : view.type === "map" ? "Places" : "Dates"}>
          <div className="form-grid">
            {view.type === "map" && (
              <Field label="Coordinates" htmlFor="view-geo">
                <SearchSelect id="view-geo" className="input small" value={String(config.geoField ?? "")} onChange={(picked) => setConfig({ ...config, geoField: Number(picked) })} choices={[...table.fields.filter((f) => f.type === "geodata").map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
            {view.type === "kanban" && (
              <Field label="Columns by" htmlFor="view-by">
                <SearchSelect id="view-by" className="input small" value={String(groupLevels(config.groupBy)[0] ?? "")} onChange={(picked) => setConfig({ ...config, groupBy: Number(picked) })} choices={[...table.fields.filter((f) => f.type === "select").map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
            {(view.type === "calendar" || view.type === "timeline") && (
              <Field label={view.type === "calendar" ? "Date" : "From"} htmlFor="view-date">
                <SearchSelect id="view-date" className="input small" value={String(config.dateField ?? "")} onChange={(picked) => setConfig({ ...config, dateField: Number(picked) })} choices={[...table.fields.filter((f) => DATE_TYPES.includes(f.type)).map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
            {view.type === "timeline" && (
              <Field label="To" htmlFor="view-until">
                <SearchSelect id="view-until" className="input small" value={String(config.endDateField ?? "")} onChange={(picked) => setConfig({ ...config, endDateField: picked ? Number(picked) : undefined })} choices={[{ value: "", label: "One day" }, ...table.fields.filter((f) => DATE_TYPES.includes(f.type)).map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
            {view.type === "timeline" && (
              <Field label="Arrows to the records that come after (a gantt)" htmlFor="view-deps">
                <SearchSelect id="view-deps" className="input small" value={String(config.dependencyField ?? "")} onChange={(picked) => setConfig({ ...config, dependencyField: picked ? Number(picked) : undefined })} choices={[{ value: "", label: "None" }, ...table.fields.filter((f) => f.type === "link" && f.options.tableId === table.id).map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
          </div>
        </Panel>
      )}

      <Panel title="Which records">
        <FilterEditor idPrefix="view-filter" fields={table.fields} filter={config.filter} onChange={(filter) => setConfig({ ...config, filter })} />
      </Panel>

      {/* the pin beside a field keeps its column still (a view of before keeps its first `frozen` ones until one is pinned here) */}
      <Panel title="Columns" help="Tick the fields the view shows; the pin keeps a column still while the others scroll.">
        <div className="stack tight">
          <FieldsChooser
            fields={table.fields}
            hidden={config.hidden ?? []}
            onChange={(hidden) => setConfig({ ...config, hidden })}
            pinned={config.pinned ?? (config.order ?? table.fields.map((f) => f.id)).filter((id) => !(config.hidden ?? []).includes(id)).slice(0, config.frozen ?? 0)}
            onPin={(pinned) => setConfig({ ...config, pinned, frozen: undefined })}
          />
          {view.type === "grid" && (
            <div className="form-grid">
              <Field label="Rows" htmlFor="view-height">
                <SearchSelect id="view-height" className="input small" value={String(config.rowHeight ?? "short")} onChange={(picked) => setConfig({ ...config, rowHeight: picked as NonNullable<typeof config.rowHeight> })} choices={[{ value: "short", label: "Short" }, { value: "medium", label: "Medium" }, { value: "tall", label: "Tall" }, { value: "extra", label: "Extra" }]} />
              </Field>
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Colours" actions={<Button small variant="ghost" icon={faPlus} onClick={() => setConfig({ ...config, colors: [...rules, { color: "#E8F0FE", filter: { join: "and", items: [] } }] })}>Add a colour</Button>}>
        <div className="stack tight">
          <div className="form-grid">
            <Field label="Colour of the records" htmlFor="view-color-by">
              <SearchSelect id="view-color-by" className="input small" value={String(config.colorBy ?? "")} onChange={(picked) => setConfig({ ...config, colorBy: picked ? Number(picked) : undefined })} choices={[{ value: "", label: "By rules only" }, ...choiceFields.map((f) => ({ value: String(f.id), label: `The colour of the choice in ${f.name}` }))]} />
            </Field>
            {view.type === "gallery" && (
              <Field label="Picture" htmlFor="view-cover">
                <SearchSelect id="view-cover" className="input small" value={String(config.coverField ?? "")} onChange={(picked) => setConfig({ ...config, coverField: picked ? Number(picked) : undefined })} choices={[{ value: "", label: "None" }, ...table.fields.filter((f) => f.type === "attachment").map((f) => ({ value: String(f.id), label: f.name }))]} />
              </Field>
            )}
          </div>
          {rules.map((rule, i) => (
            <div key={i} className="rule stack tight">
              <div className="inline-form">
                <input type="color" aria-label="Colour" value={rule.color} onChange={(e) => setRule(i, { ...rule, color: e.target.value.toUpperCase() })} />
                <span>for the records where</span>
                <IconButton icon={faTrash} label="Remove the colour" danger onClick={() => setRule(i, null)} />
              </div>
              <FilterEditor idPrefix={`view-color-${i}`} fields={table.fields} filter={rule.filter} onChange={(filter) => setRule(i, { ...rule, filter })} />
            </div>
          ))}
        </div>
      </Panel>

      {(table.isPeople || !table.fixed) && (
        <Panel title="Sharing">
          <div className="stack tight">
            {table.isPeople && (
              <label className="checkbox">
                <input type="checkbox" checked={config.group === true} onChange={(e) => setConfig({ ...config, group: e.target.checked })} />
                A group: the people in this view get the rules of this group, and may get a role of the ERP (Settings › Registry)
              </label>
            )}
            {!table.fixed && (
              <label className="checkbox">
                <input type="checkbox" checked={config.shared === true} onChange={(e) => setConfig({ ...config, shared: e.target.checked })} />
                Public: anybody with the address reads these records, with the fields shown only (the website)
              </label>
            )}
            {config.shared && (
              <>
                <Field label="Address" htmlFor="view-slug"><input id="view-slug" className="input small" placeholder="members" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
                <label className="checkbox">
                  <input type="checkbox" checked={config.sharedDownload === true} onChange={(e) => setConfig({ ...config, sharedDownload: e.target.checked })} />
                  Who opens it may download the records (CSV)
                </label>
                <Field label={view.config.hasPassword && password === undefined ? "Password (it has one: type a new one to change it)" : "Password (optional)"} htmlFor="view-password">
                  <span className="inline-form">
                    <input id="view-password" className="input small" type="password" autoComplete="new-password" value={password ?? ""} onChange={(e) => setPassword(e.target.value)} />
                    {view.config.hasPassword && <Button small variant="ghost" onClick={() => setPassword(null)}>No password</Button>}
                  </span>
                  <span className="hint">Sent in the header X-View-Password, never in the address.</span>
                </Field>
              </>
            )}
            {publicUrl && <span className="hint">Public address: <a href={publicUrl} target="_blank" rel="noreferrer">{publicUrl}</a></span>}
          </div>
        </Panel>
      )}

      {/* one save for every section, always in sight */}
      <div className="inline-form view-save">
        <Button small onClick={save}>Save the view</Button>
        {saved.dirty && <span className="muted">Changes not saved yet</span>}
      </div>
    </>
  );
}

// --- access -------------------------------------------------------------------------------------

const LEVELS: { value: AccessLevel; label: string }[] = [{ value: "read", label: "Read" }, { value: "edit", label: "Edit" }, { value: "manage", label: "Manage" }];

function AccessTab({ table }: { table: RegTable }) {
  const act = useAction();
  const settings = useQuery({ queryKey: ["registry-settings"], queryFn: registry.settings });
  // what is written is kept while it is typed; the panel starts over (key) when the rules are saved
  const [initial] = useState<AccessRule[]>(table.access ?? []);
  const [rules, setRules, saved] = useDraft<AccessRule[]>(`registry:access:${table.id}`, initial, { base: JSON.stringify(initial) });
  const groups = settings.data?.groups ?? [];
  const peopleLinks = table.fields.filter((f) => f.type === "link" && f.options.tableId === settings.data?.peopleTableId);
  const update = (i: number, change: Partial<AccessRule>) => setRules(rules.map((r, k) => (k === i ? { ...r, ...change } : r)));
  const whoValue = (r: AccessRule) => (r.who.kind === "group" ? `group:${r.who.groupId}` : r.who.kind === "self" ? `self:${r.who.linkFieldId ?? ""}` : "everyone");
  const whoFrom = (v: string): AccessRule["who"] => {
    if (v.startsWith("group:")) return { kind: "group", groupId: Number(v.slice(6)) };
    if (v.startsWith("self:")) return v === "self:" ? { kind: "self" } : { kind: "self", linkFieldId: Number(v.slice(5)) };
    return { kind: "everyone" };
  };
  return (
    <Panel title="Who sees and changes this table" actions={<Button small icon={faPlus} onClick={() => setRules([...rules, { who: { kind: "everyone" }, level: "read" }])}>Add a rule</Button>} help={<>
        The admins of the ERP always manage everything. The rules add up: the highest level wins; a field is seen if one rule shows it. A rule with "Only the records where" holds on those records alone: it reads and changes them, it never adds new ones (forms do). Without rules, only the admins see the table.
        {groups.length === 0 && " There are no groups yet: a group is a view of the people table marked as a group."}
      </>}>
      <DraftNote draft={saved} name="The access rules" />
      {rules.map((r, i) => (
        <div key={i} className="rule stack tight">
          <div className="inline-form">
            <SearchSelect className="input small" label="Who" value={String(whoValue(r))} onChange={(picked) => update(i, { who: whoFrom(picked) })} choices={[{ value: "everyone", label: "Everybody who signs in" }, ...groups.map((g) => ({ value: `group:${g.id}`, label: `Group: ${g.name}` })), ...(table.isPeople ? [{ value: "self:", label: "Each person, on their own record" }] : []), ...peopleLinks.map((f) => ({ value: `self:${f.id}`, label: `Each person, on the records where ${f.name} is them` }))]} />
            <Chips label="Level" value={r.level} onChange={(level) => update(i, { level })} options={LEVELS} />
            <IconButton icon={faTrash} label="Remove the rule" danger onClick={() => setRules(rules.filter((_, k) => k !== i))} />
          </div>
          <Field label="Only the records where (empty: all of them)">
            <FilterEditor idPrefix={`access-where-${i}`} fields={table.fields} filter={r.where} onChange={(where) => update(i, { where: where.items.length > 0 ? where : undefined })} />
          </Field>
          <Field label="Fields they see"><FieldsChooser fields={table.fields} hidden={r.hidden ?? []} onChange={(hidden) => update(i, { hidden })} /></Field>
          {r.level !== "read" && (
            <Field label="Fields they may change">
              <FieldsChooser fields={table.fields.filter((f) => !COMPUTED.includes(f.type) && !(r.hidden ?? []).includes(f.id))} hidden={r.readOnly ?? []} onChange={(readOnly) => update(i, { readOnly })} />
            </Field>
          )}
        </div>
      ))}
      <div><Button small onClick={async () => { if (await act(() => registry.updateTable(table.id, { access: rules }))) saved.discard(); }}>Save the rules</Button></div>
    </Panel>
  );
}

// --- webhooks -----------------------------------------------------------------------------------

const EVENTS = ["create", "update", "delete", "comment"];

/** "Name: value" lines as headers, and back. */
const headersText = (h?: Record<string, string>) => Object.entries(h ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n");
const headersFrom = (text: string) => Object.fromEntries(text.split("\n").map((line) => line.split(/:(.*)/s).map((x) => x.trim())).filter(([k, v]) => k && v !== undefined).map(([k, v]) => [k!, v!]));

function WebhooksTab({ table }: { table: RegTable }) {
  const act = useAction();
  const hooks = useQuery({ queryKey: ["registry-webhooks", table.id], queryFn: () => registry.webhooks(table.id) });
  // the webhook being changed (its id, or «new»), remembered with its form: coming back to the page it is open with what was written
  const [editing, setEditing] = useRemembered<number | "new" | null>(`registry:webhooks:${table.id}:editing`, null, (id) => (id === null ? null : `registry:webhook:${table.id}:${id}`));
  const [logOf, setLogOf] = useState<number | null>(null);
  const log = useQuery({ queryKey: ["registry-webhook-log", logOf], queryFn: () => registry.webhookLog(logOf!), enabled: logOf !== null });
  return (
    <>
      <Panel
        title="Webhooks"
        help="After a change is saved the server sends the record to the address (n8n), signed: header X-Registry-Signature = sha256=HMAC of the body with the secret."
        actions={<Button small icon={faPlus} onClick={() => setEditing("new")}>Add a webhook</Button>}
      >
        {editing === "new" && (
          <RowAction loose eyebrow="New webhook" title={`In ${table.name}`} onClose={() => setEditing(null)}>
            <WebhookForm key="new" table={table} hook={null} onDone={() => setEditing(null)} />
          </RowAction>
        )}
        <TableScroll>
          <Table>
            <thead><tr><th>NAME</th><th>ADDRESS</th><th>EVENTS</th><th>SECRET</th><th /></tr></thead>
            <tbody>
              {(hooks.data ?? []).map((h) => (
                <Fragment key={h.id}>
                  <tr className={logOf === h.id || editing === h.id ? "row-selected" : undefined}>
                    <td>{h.name}{!h.active && <span className="pill teal"> off</span>}</td>
                    <td className="mono">{h.options.method ?? "POST"} {h.url}</td>
                    <td>{h.events.join(", ")}{h.options.when === "becomes" ? " · when it starts matching" : ""}{h.options.fields?.length ? ` · ${h.options.fields.join(", ")}` : ""}</td>
                    <td><IconButton icon={faCopy} label="Copy the secret" onClick={() => navigator.clipboard.writeText(h.secret)} /></td>
                    <td className="num nowrap">
                      <Button small variant="ghost" onClick={() => act(() => registry.testWebhook(h.id)).then(() => setLogOf(h.id))}>Test</Button>
                      <Button small variant="ghost" onClick={() => setLogOf(h.id)}>Log</Button>
                      <Button small variant="ghost" onClick={() => act(() => registry.updateWebhook(h.id, { active: !h.active }))}>{h.active ? "Turn off" : "Turn on"}</Button>
                      <IconButton icon={faPen} label={`Change ${h.name}`} onClick={() => setEditing(h.id)} />
                      <IconButton icon={faClone} label={`Duplicate ${h.name}`} onClick={() => act(() => registry.duplicateWebhook(h.id))} />
                      <IconButton icon={faTrash} label={`Delete ${h.name}`} danger onClick={() => act(() => registry.deleteWebhook(h.id))} />
                    </td>
                  </tr>
                  {logOf === h.id && (
                    <RowAction colSpan={5} eyebrow="Webhook calls" title={h.name} onClose={() => setLogOf(null)}>
                      <ol className="history-list">
                        {(log.data ?? []).map((c) => <li key={c.id}>{c.at.slice(0, 19).replace("T", " ")} · {c.event} {c.recordId ? `#${c.recordId}` : ""} · {c.status ?? "no answer"} {c.error ?? ""}</li>)}
                        {log.data?.length === 0 && <li className="muted">No calls yet.</li>}
                      </ol>
                    </RowAction>
                  )}
                  {editing === h.id && (
                    <RowAction colSpan={5} eyebrow="Change webhook" title={h.name} context={[["Address", `${h.options.method ?? "POST"} ${h.url}`]]} onClose={() => setEditing(null)}>
                      <WebhookForm key={h.id} table={table} hook={h} onDone={() => setEditing(null)} />
                    </RowAction>
                  )}
                </Fragment>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      </Panel>
    </>
  );
}

/** What is written in the form of a webhook (not its headers). */
interface WebhookDraft {
  name: string;
  url: string;
  events: string[];
  filter: NonNullable<Webhook["filter"]> | undefined;
  method: NonNullable<WebhookOptions["method"]>;
  body: string;
  fields: string[];
  when: NonNullable<WebhookOptions["when"]>;
}

/** A webhook as NocoDB makes them: address, method, headers, a body from a template, when it is called. */
function WebhookForm({ table, hook, onDone }: { table: RegTable; hook: Webhook | null; onDone: () => void }) {
  const act = useAction();
  // what is written is kept while it is typed (docs/stile-interfaccia.md), except the headers: they often hold a key (Authorization)
  const [initial] = useState<WebhookDraft>(() => ({
    name: hook?.name ?? "",
    url: hook?.url ?? "",
    events: hook?.events ?? ["create", "update"],
    filter: hook?.filter ?? undefined,
    method: hook?.options.method ?? "POST",
    body: hook?.options.body ?? "",
    fields: hook?.options.fields ?? [],
    when: hook?.options.when ?? "matches",
  }));
  const [form, setForm, saved] = useDraft<WebhookDraft>(`registry:webhook:${table.id}:${hook?.id ?? "new"}`, initial, { base: JSON.stringify(initial) });
  const { name, url, events, filter, method, body, fields, when } = form;
  const setOf = fieldSetter(setForm);
  const [setName, setUrl, setEvents, setFilter, setMethod, setBody, setFields, setWhen] =
    [setOf("name"), setOf("url"), setOf("events"), setOf("filter"), setOf("method"), setOf("body"), setOf("fields"), setOf("when")];
  const [headers, setHeaders] = useState(headersText(hook?.options.headers));
  const submit = async () => {
    const values = { name, url, events, filter: filter && filter.items.length ? filter : null, method, headers: headersFrom(headers), body: body.trim() || null, fields, when };
    if (await act(() => (hook ? registry.updateWebhook(hook.id, values) : registry.createWebhook(table.id, values)))) {
      saved.discard();
      onDone();
    }
  };
  return (
    <FormPanel title={hook ? `Change ${hook.name}` : "New webhook"} submitLabel={hook ? "Save" : "Add webhook"} canSubmit={name.trim() !== "" && /^https?:\/\//.test(url) && events.length > 0} onSubmit={submit} onCancel={() => saved.leave(onDone)} layout="stack">
      <DraftNote draft={saved} name={hook?.name} />
      <div className="form-grid">
        <Field label="Name" htmlFor="hook-name"><input id="hook-name" className="input small" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Method" htmlFor="hook-method">
          <SearchSelect id="hook-method" className="input small" value={String(method)} onChange={(picked) => setMethod(picked as typeof method)} choices={[...["POST", "PUT", "PATCH", "GET", "DELETE"].map((m) => ({ value: String(m), label: m }))]} />
        </Field>
        <Field label="Address" htmlFor="hook-url" className="wide"><input id="hook-url" className="input small" placeholder="https://n8n…/webhook/…" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      </div>
      <div className="checks">
        {EVENTS.map((ev) => (
          <label key={ev} className="checkbox"><input type="checkbox" checked={events.includes(ev)} onChange={(e) => setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))} /> {ev}</label>
        ))}
      </div>
      <Field label="Only for the records where (optional)"><FilterEditor idPrefix="hook-filter" fields={table.fields} filter={filter} onChange={setFilter} /></Field>
      <Chips label="When" value={when} onChange={setWhen} options={[{ value: "matches", label: "Every change of a record that matches" }, { value: "becomes", label: "Only when a record starts matching" }]} />
      <Field label="An update counts only if one of these fields changed (none: any)">
        <FieldsChooser fields={table.fields} hidden={table.fields.filter((f) => !fields.includes(f.name)).map((f) => f.id)} onChange={(hidden) => setFields(table.fields.filter((f) => !hidden.includes(f.id)).map((f) => f.name))} />
      </Field>
      <Field label="Headers, one per line" htmlFor="hook-headers"><textarea id="hook-headers" className="input mono" rows={2} placeholder="Authorization: Bearer …" value={headers} onChange={(e) => setHeaders(e.target.value)} /></Field>
      <Field label="Body (optional: without it, the whole event as JSON)" htmlFor="hook-body">
        <textarea id="hook-body" className="input mono" rows={4} placeholder={'{"text": "{{record.fields.Name}} is now {{record.fields.State}}"}'} value={body} onChange={(e) => setBody(e.target.value)} />
        <span className="hint">{"{{path}} writes a value, {{json path}} writes it as JSON, {{#each list}}…{{/each}} and {{#if path}}…{{else}}…{{/if}}, like the templates of NocoDB."}</span>
      </Field>
    </FormPanel>
  );
}

// --- import -------------------------------------------------------------------------------------

function ImportTab({ table }: { table: RegTable }) {
  const act = useAction();
  // the sheets of the file (a CSV is one), the one chosen, and the field each of its columns goes to
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[]>([]);
  const [sheet, setSheet] = useState(0);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  // what was chosen the last time, kept in the browser per table: the same file again finds its columns, keys and choices
  const [last, setLast] = useState<ImportChoices>(() => readImportChoices(table.id));
  const remember = (next: Partial<ImportChoices>) => setLast(saveImportChoices(table.id, { ...last, ...next }));
  const { mode, keys, onlyEmpty } = last;
  const setMode = (m: "create" | "upsert") => remember({ mode: m });
  const setKeys = (k: string[]) => remember({ keys: k });
  const setOnlyEmpty = (o: boolean) => remember({ onlyEmpty: o });
  const [result, setResult] = useState<Awaited<ReturnType<typeof registry.importCsv>> | null>(null);
  const fields = table.fields.filter((f) => !COMPUTED.includes(f.type) && f.type !== "attachment");
  const rows = fromHeader(sheets[sheet]?.rows ?? []);
  const header = rows[0] ?? [];
  // a column goes to the field chosen for it the last time, or else to the field of the same name
  const choose = (all: typeof sheets, index: number) => {
    setSheet(index);
    if (all[index]) remember({ sheet: all[index].name });
    const head = fromHeader(all[index]?.rows ?? [])[0] ?? [];
    setMapping(head.map((name) => {
      const before = last.columns[name.trim()];
      if (before !== undefined) return before && fields.some((f) => f.name === before) ? before : null;
      return fields.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())?.name ?? null;
    }));
    setResult(null);
  };
  const load = async (file: File) => {
    const all = file.name.toLowerCase().endsWith(".xlsx") ? await sheetsOf(file) : [{ name: file.name, rows: csvRows(await file.text()) }];
    setSheets(all);
    choose(all, Math.max(0, all.findIndex((s) => s.name === last.sheet)));
  };
  const mapColumn = (i: number, field: string | null) => {
    setMapping(mapping.map((m, k) => (k === i ? field : m)));
    remember({ columns: { ...last.columns, [header[i]!.trim()]: field } });
    setResult(null);
  };
  const mapped = [...new Set(mapping.filter((m): m is string => m !== null))];
  const csv = rows.length > 1 ? mappedCsv(rows, mapping) : "";
  const run = (dryRun: boolean) =>
    act(async () => setResult(await registry.importCsv(table.id, { csv, mode, ...(mode === "upsert" ? { keys: keys.filter((k) => k !== ""), onlyEmpty } : {}), dryRun })));
  return (
    <Panel title="Import a CSV or an Excel file" help={<>The columns go to the fields of the same name, or to the ones chosen. The names are in the first row with two cells or more (a title above them is skipped). Links by the name of the linked record (import the linked tables first). Checked first; nothing is saved unless every row is right.</>}>
      <div className="stack tight">
        <input type="file" accept=".csv,text/csv,.xlsx" aria-label="File to import" onChange={(e) => { const f = e.target.files?.[0]; if (f) void act(() => load(f)); }} />
        {sheets.length > 1 && (
          <Field label="Sheet" htmlFor="import-sheet">
            <SearchSelect id="import-sheet" className="input small" value={String(sheet)} onChange={(picked) => choose(sheets, Number(picked))} choices={[...sheets.map((s, i) => ({ value: String(i), label: s.name }))]} />
          </Field>
        )}
        {header.length > 0 && (
          <div className="form-grid">
            {header.map((name, i) => (
              <Field key={i} label={name || `Column ${i + 1}`} htmlFor={`import-col-${i}`}>
                <SearchSelect id={`import-col-${i}`} className="input small" value={String(mapping[i] ?? "")} onChange={(picked) => mapColumn(i, picked || null)} choices={[{ value: "", label: "Leave out" }, ...fields.map((f) => ({ value: f.name, label: f.name }))]} />
              </Field>
            ))}
          </div>
        )}
        <Chips label="How" value={mode} onChange={(m) => { setMode(m); setResult(null); }} options={[{ value: "create", label: "Add every row" }, { value: "upsert", label: "Change the matching records, add the others" }]} />
        {mode === "upsert" && (
          <>
            {/* the keys are tried in order: a row without the first one is matched by the next */}
            <div className="inline-form">
              {[...keys.filter((k) => k !== ""), ""].slice(0, 3).map((k, i) => (
                <SearchSelect key={i} className="input small" label={i === 0 ? "Matching by" : `Then by, key ${i + 1}`} value={String(k)} onChange={(picked) => { setKeys([...keys.filter((x) => x !== "").slice(0, i), picked].filter((x) => x !== "")); setResult(null); }} choices={[{ value: "", label: String(i === 0 ? "Matching by…" : "Then by…") }, ...mapped.filter((m) => m === k || !keys.includes(m)).map((m) => ({ value: String(m), label: m }))]} />
              ))}
            </div>
            <label className="checkbox"><input type="checkbox" checked={onlyEmpty} onChange={(e) => { setOnlyEmpty(e.target.checked); setResult(null); }} /> Fill only the empty fields: what a record has stays, and the differences are listed</label>
          </>
        )}
        <div className="inline-form">
          <Button small variant="ghost" disabled={csv === "" || (mode === "upsert" && keys.length === 0)} onClick={() => run(true)}>Check</Button>
          <Button small disabled={csv === "" || !result || result.errors.length > 0} onClick={() => run(false)}>Import</Button>
        </div>
        {result && (
          <div className={result.errors.length ? "hint error" : "hint"}>
            {result.saved ? "Imported: " : "It would make "}{result.create} new, {result.update} changed, of {result.rows} rows.
            {result.ignoredColumns.length > 0 && ` Columns left out: ${result.ignoredColumns.join(", ")}.`}
            {result.errors.map((e, i) => <div key={i}>Row {e.row}: {e.message}</div>)}
            {(result.differencesCount ?? 0) > 0 && (
              <details>
                <summary>{result.differencesCount} values differ from the file and are kept as they are</summary>
                {result.differences!.map((d, i) => <div key={i}>Row {d.row} · {d.field}: kept «{d.kept}», the file says «{d.file}»</div>)}
              </details>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

/** The choices of the last import of a table: the field of each column by its name (null: left out), the sheet, the way and the keys. */
interface ImportChoices {
  columns: Record<string, string | null>;
  sheet?: string;
  mode: "create" | "upsert";
  keys: string[];
  onlyEmpty: boolean;
}

const importKey = (tableId: number) => `registry:import:${tableId}`;

function readImportChoices(tableId: number): ImportChoices {
  const empty: ImportChoices = { columns: {}, mode: "create", keys: [], onlyEmpty: false };
  try {
    return { ...empty, ...(JSON.parse(localStorage.getItem(importKey(tableId)) ?? "{}") as Partial<ImportChoices>) };
  } catch {
    return empty;
  }
}

function saveImportChoices(tableId: number, choices: ImportChoices): ImportChoices {
  localStorage.setItem(importKey(tableId), JSON.stringify(choices));
  return choices;
}

// --- the table itself ---------------------------------------------------------------------------

function TableTab({ table }: { table: RegTable }) {
  const act = useAction();
  const isAdmin = useMe().role === "admin";
  // what is written is kept while it is typed; the panel starts over (key) when the table is saved
  const [initial] = useState({ name: table.name, section: table.section, icon: table.icon, description: table.description });
  const [form, setForm, saved] = useDraft(`registry:table:${table.id}`, initial, { base: JSON.stringify(initial) });
  const { name, section, icon, description } = form;
  const setOf = fieldSetter(setForm);
  const [setName, setSection, setIcon, setDescription] = [setOf("name"), setOf("section"), setOf("icon"), setOf("description")];
  const [withRecords, setWithRecords] = useState(true);
  // the colour of the links to its records: a label, that an admin changes (docs/etichette.md)
  const colour = useLabels().choice("registry-table", String(table.id), table.name);
  const duplicate = async () => {
    let id = 0;
    let skipped: string[] = [];
    if (await act(async () => ({ id, skippedFields: skipped } = await registry.duplicateTable(table.id, { records: withRecords })))) {
      if (skipped.length) window.alert(`The copy is made. Left out: ${skipped.join(", ")} (links, and what reads them, belong to a pair).`);
      window.location.assign(`/registry/${id}`);
    }
  };
  return (
    <Panel title="The table" actions={isAdmin && !table.fixed && <IconButton icon={faTrash} label="Delete the table" danger onClick={() => window.confirm(`Delete ${table.name} with all its records? It cannot be undone.`) && act(() => registry.deleteTable(table.id)).then((done) => done && window.location.assign("/registry"))} />}>
      <DraftNote draft={saved} name={table.name} />
      <div className="form-grid">
        <Field label="Name" htmlFor="table-name"><input id="table-name" className="input small" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {!table.fixed && <Field label="Section of the menu" htmlFor="table-section"><input id="table-section" className="input small" placeholder="HR & Recruitment" value={section} onChange={(e) => setSection(e.target.value)} /></Field>}
        <Field label="Icon (an emoji)" htmlFor="table-icon"><input id="table-icon" className="input small" value={icon} onChange={(e) => setIcon(e.target.value)} /></Field>
        <Field label="What it is for" htmlFor="table-description" className="wide"><input id="table-description" className="input small" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
      {colour.recolor && (
        <Field label="Colour of its links">
          <Swatches colors={colour.recolor.colors} value={colour.color} name={table.name} none={colour.recolor.none} onChoose={colour.recolor.save} />
        </Field>
      )}
      <div><Button small onClick={async () => { if (await act(() => registry.updateTable(table.id, { name, icon, description, ...(table.fixed ? {} : { section }) }))) saved.discard(); }}>Save</Button></div>
      {isAdmin && !table.fixed && (
        <div className="inline-form">
          <Button small variant="ghost" icon={faClone} onClick={duplicate}>Duplicate the table</Button>
          <label className="checkbox"><input type="checkbox" checked={withRecords} onChange={(e) => setWithRecords(e.target.checked)} /> with its records</label>
        </div>
      )}
    </Panel>
  );
}
