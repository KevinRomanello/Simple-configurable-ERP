import { faCheck, faCoins, faCopy, faHourglassHalf, faTag, faTrash, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ColDef, ColGroupDef, ICellRendererParams, ValueSetterParams } from "ag-grid-community";
import { Fragment } from "react";
import type { FiguresPatch, LinePatch } from "./api";
import type { CalcLine, Phase, PhaseCalc } from "../../core/calcTypes";
import type { Fund } from "./types";
import type { Season } from "../../platform/types";
import { ArrivalPill } from "./ArrivalPill";
import { arrivalTitle } from "./arrivalTitle";
import { keysForSearch, SearchSelectEditor } from "../../core/SearchSelect";
import { choicesWithNone, Label, type Labels } from "../../platform/labels";
import { date, money, quantity } from "../../core/format";
import { carLabel } from "../../platform/season";
import { missingMake, missingMakeText } from "./missingMake";
import { gridCompare } from "../../core/sort";
import { columnHelp } from "./columnHelp";
import { canCopyToActual } from "./copyToActual";

/** The pinned "yellow row" of a project: same shape as a line, but only results. */
type PhaseView = Partial<PhaseCalc> & Pick<PhaseCalc, "amounts" | "teamVatCents">;
export interface SubtotalRow {
  isSubtotal: true;
  item: string;
  estimate: PhaseView;
  actual: PhaseView;
}
export type Row = CalcLine | SubtotalRow;

/** Everything the dropdowns need. */
export interface GridLookups {
  categories: string[];
  priorities: string[];
  vatRates: number[];
  /** The funds a line can be paid from in each phase (see GET /api/funds?phase=), and every fund by id and by name. */
  funds: Record<Phase, Fund[]>;
  fundById: Map<number, Fund>;
  fundByName: Map<string, Fund>;
  supplierNames: string[];
  supplierIdByName: Map<string, number>;
  /** Every season with its car, and the season of the page: its car is the one of a line where none is chosen. */
  cars: Season[];
  seasonId: number;
  /** The labels of the site: the colours of the categories, the priorities and the rates in their lists. */
  labels: Labels;
  /** Whether the inventory says where the goods are (the slot `arrivals`): without it, no ARRIVED, no arrival date of ACTUAL, no state of arrival. */
  arrivals: boolean;
}

/** The season whose car a line is for: the one chosen on it, or the season of the page. */
export const carSeasonOf = (lookups: Pick<GridLookups, "cars" | "seasonId">, line: Pick<CalcLine, "carSeasonId">) =>
  lookups.cars.find((s) => s.id === (line.carSeasonId ?? lookups.seasonId));

/** The entries of a list whose rows hold the name. */
export const namesOf = (names: string[]) => names.map((name) => ({ value: name, label: name }));

/** The VAT rates to choose from, after none. */
export const rateChoices = (lookups: Pick<GridLookups, "labels" | "vatRates">) =>
  choicesWithNone(lookups.labels, "vat-rate", lookups.vatRates.map((r) => ({ value: String(r), label: `${r}%` })));

/** The rates of a cell ("22%", "22% / 11%" for a line of several funds), each with its label. */
const rateLabels = (text: string | null) =>
  (text || "").split(" / ").filter(Boolean).map((rate, i) => (
    <Fragment key={rate}>
      {i > 0 && " / "}
      <Label kind="vat-rate" value={rate.replace("%", "")} name={rate} />
    </Fragment>
  ));

/** Sends a change of one line to the server (the grid never edits its own data). */
export type Commit = (line: CalcLine, patch: Omit<LinePatch, "version">) => void;

const isLine = (row: Row | undefined): row is CalcLine => row !== undefined && !("isSubtotal" in row);

const SUBTOTAL_VAT_TIP = "The VAT the team pays out of its own money: what a fund covers is not counted here";
const INCOMPLETE_TIP = "CASH FROM or VAT % is missing: the VAT is not counted yet";
const PHASE_LABEL: Record<Phase, string> = { estimate: "EXPECTED", actual: "ACTUAL" };

/** A line is incomplete while a phase with data has no fund (or no VAT rate for the team fund). */
const isIncomplete = (line: CalcLine) =>
  (["estimate", "actual"] as const).some((phase) => line[phase].figures !== null && !line[phase].amounts.complete);

/** The phases in which the funds of a line cannot cover it. */
const shortPhases = (line: CalcLine) => (["estimate", "actual"] as const).filter((phase) => line[phase].shortCents > 0);

const SHORT_HINT = "Add another fund of the same group in ALSO FROM.";

interface StatusIcon {
  key: string;
  icon: IconDefinition;
  tone: "warning" | "error" | "success";
  tip: string;
}

/** The icons of the status column of a line, in order: what is wrong with it first, then where its goods are, then the make and model. */
export function statusIcons(line: CalcLine, arrivals: boolean): StatusIcon[] {
  const status = arrivals ? line.arrival.status : "planned";
  const arrived = arrivalTitle[status];
  const short = shortPhases(line).map((phase) => `${PHASE_LABEL[phase]}: the funds are ${money(line[phase].shortCents)} short. ${SHORT_HINT}`);
  const icons: (StatusIcon | false)[] = [
    isIncomplete(line) && { key: "incomplete", icon: faTriangleExclamation, tone: "warning", tip: INCOMPLETE_TIP },
    short.length > 0 && { key: "short", icon: faCoins, tone: "error", tip: short.join("\n") },
    (status === "ordered" || status === "partial") && { key: "waiting", icon: faHourglassHalf, tone: "warning", tip: arrived },
    status === "received" && { key: "arrived", icon: faCheck, tone: "success", tip: arrived },
    status === "over" && { key: "over", icon: faTriangleExclamation, tone: "error", tip: arrived },
    missingMake(line).length > 0 && { key: "make", icon: faTag, tone: "warning", tip: missingMakeText(missingMake(line)) },
  ];
  return icons.filter((icon) => icon !== false);
}

/** What the icons of the status column mean: shown at once when the pointer is over the cell. */
function statusTip(row: Row | undefined, arrivals: boolean): string | undefined {
  const tips = isLine(row) ? statusIcons(row, arrivals).map((icon) => icon.tip) : [];
  return tips.length > 0 ? tips.join("\n") : undefined;
}

/** The status column is as wide as three icons need (84 px); a line with a fourth makes it wider by what that icon takes. */
const statusWidth = (icons: number) => 84 + Math.max(0, icons - 3) * 24;

/** The most icons any of these lines shows at once: it sets the width of their status column. */
export const mostStatusIcons = (lines: CalcLine[], arrivals: boolean) => Math.max(0, ...lines.map((l) => statusIcons(l, arrivals).length));

/** The funds that can pay the rest of a line after its first fund: only others of the same group (never the team's own money). */
function companionNames(lookups: GridLookups, phase: Phase, line: CalcLine): string[] {
  const chosen = line[phase].figures?.fundIds ?? [];
  const first = lookups.fundById.get(chosen[0] ?? -1);
  if (!first || first.kind === "team" || first.type !== "fund") return [];
  return lookups.funds[phase]
    .filter((f) => !chosen.includes(f.id))
    .filter((f) => f.kind === "external" && f.type === "fund" && f.group !== null && f.group.toLowerCase() === first.group?.toLowerCase())
    .map((f) => f.name);
}
/** Whether the price of this phase of a line was typed with the VAT in it. */
const typedWithVat = (row: Row | undefined, phase: Phase) => isLine(row) && row[phase].figures?.unitGrossE4 != null;
const PRICE_WITH_VAT_TIP = "Worked out from the price with VAT. Type a net price here to keep that one instead.";
const PARTIAL_NEEDS_NET_TIP = "A partial sponsor takes the VAT only on what it does not cover: type the net price.";
const blank = (value: unknown) => value === "" || value === null || value === undefined;

/** A cell the person can change: calls `commit` instead of writing into the grid. */
function editableCell(
  commit: Commit,
  toPatch: (value: any) => Omit<LinePatch, "version">,
  allowed: (line: CalcLine) => boolean = () => true,
): Pick<ColDef<Row>, "editable" | "valueSetter"> {
  return {
    editable: (p) => isLine(p.data) && !p.node.rowPinned && allowed(p.data),
    valueSetter: (p: ValueSetterParams<Row>) => {
      // an editor closed without a choice hands back what the cell showed: that is no change
      if (isLine(p.data) && p.newValue !== p.oldValue) commit(p.data, toPatch(p.newValue));
      return false; // the screen reloads the real value from the server
    },
  };
}

/** The VAT rate a fund puts on a line: its own for a sponsor, the one typed on the line for the team fund. */
function ratesOf(lookups: GridLookups, fundId: number, lineRate: number | null): number | null {
  const fund = lookups.fundById.get(fundId);
  return !fund || fund.kind === "team" ? lineRate : fund.vatRate;
}

/** Whether the person types the VAT rate on this line: only when the team fund pays (or nobody does yet). */
const choosesOwnRate = (lookups: GridLookups, fundIds: number[]) =>
  fundIds.length === 0 || fundIds.some((id) => lookups.fundById.get(id)?.kind === "team");

/** What each fund of a line pays, and what is missing. */
export function fundTip(row: Row | undefined, phase: Phase, lookups: GridLookups): string | undefined {
  if (!isLine(row)) return undefined;
  const { shares, shortCents, paidCents, teamFundCents, teamVatCents } = row[phase];
  if (shares.length === 0) return undefined;
  const lines = shares.map((s) =>
    // goods paid with a counter-invoice: the sponsor gives the goods, the team's own money pays the VAT of the invoice
    lookups.fundById.get(s.fundId)?.type === "gift_vat"
      ? `${s.fundName}: the counter-invoice (VAT ${money(s.vatCents)}) is paid with the team's money`
      : `${s.fundName}: ${money(s.drawnCents)}`,
  );
  if (shortCents > 0) lines.push(`${money(shortCents)} missing: not enough in the fund`);
  // payments of the register tied to this line (only when the BANK comes from the register)
  if (paidCents > 0) lines.push(paidCents >= teamFundCents + teamVatCents ? `Paid from the register: ${money(paidCents)}` : `Paid from the register: ${money(paidCents)} of ${money(teamFundCents + teamVatCents)}`);
  return lines.join("\n");
}

function phaseColumns(phase: Phase, lookups: GridLookups, commit: Commit, moreFunds: MoreFunds): ColDef<Row>[] {
  const fig = (r: Row | undefined) => r?.[phase].figures ?? null;
  const amountsOf = (r: Row | undefined) => r?.[phase].amounts;
  const patchFigures = (patch: FiguresPatch) => ({ figures: { [phase]: patch } });
  const asNumber = (value: unknown) => (blank(value) ? null : Number(value));

  const amountColumn = (
    id: string, headerName: string, pick: (a: PhaseCalc["amounts"]) => number, width = 118, bold = false,
  ): ColDef<Row> => ({
    colId: `${phase}.${id}`,
    headerName,
    width,
    cellClass: "calc",
    // the VAT of a subtotal is only what the team pays (the rows of the lines show the VAT of each line)
    ...(id === "vat" ? { tooltipValueGetter: (p: { data?: Row }) => (p.data && !isLine(p.data) ? SUBTOTAL_VAT_TIP : undefined) } : {}),
    // like the old sheet: zero is blank, except for the VAT column
    valueGetter: (p) => {
      const amounts = amountsOf(p.data);
      return amounts ? money(pick(amounts), id !== "vat") : "";
    },
    // sorted by the amount, not by the text it is shown as; a blank cell is an empty value
    comparator: (_a, _b, nodeA, nodeB, isDescending) => {
      const amountOf = (row: Row | undefined) => {
        const amounts = amountsOf(row);
        const cents = amounts ? pick(amounts) : 0;
        return cents === 0 && id !== "vat" ? null : cents;
      };
      return gridCompare(amountOf(nodeA.data), amountOf(nodeB.data), isDescending);
    },
    ...(bold ? { cellStyle: { fontWeight: 700 } } : {}),
  });

  return [
    {
      colId: `${phase}.quantity`,
      headerName: "QTY",
      width: 80,
      headerClass: "phase-start", // the bar that divides expected from actual
      cellClass: ["num", "phase-start"],
      valueGetter: (p) => (fig(p.data) ? fig(p.data)!.quantityMilli / 1000 : null),
      cellEditor: "agNumberCellEditor",
      cellEditorParams: { min: 0, precision: 3 },
      ...editableCell(commit, (v) => patchFigures({ quantity: asNumber(v) })),
    },
    // the price is typed in one of these two, whichever the person has in hand: the other is worked out from it
    {
      colId: `${phase}.unitNetCost`,
      headerName: "NET UNIT COST",
      width: 120,
      cellClass: (p) => (typedWithVat(p.data, phase) ? ["num", "cell-derived"] : "num"),
      tooltipValueGetter: (p) => (typedWithVat(p.data, phase) ? PRICE_WITH_VAT_TIP : undefined),
      valueGetter: (p) => (isLine(p.data) && fig(p.data) ? p.data[phase].unitPriceE4.net / 10_000 : null),
      valueFormatter: (p) => (p.value == null ? "" : money(Math.round(p.value * 100))),
      cellEditor: "agNumberCellEditor",
      cellEditorParams: { min: 0, precision: 4 },
      ...editableCell(commit, (v) => patchFigures({ unitNetCost: asNumber(v) })),
    },
    {
      colId: `${phase}.unitGrossCost`,
      headerName: "GROSS UNIT COST",
      width: 130,
      cellClass: (p) => (fig(p.data) && !typedWithVat(p.data, phase) ? ["num", "cell-derived"] : "num"),
      tooltipValueGetter: (p) => (isLine(p.data) && p.data[phase].figures?.sponsorType === "partial" ? PARTIAL_NEEDS_NET_TIP : undefined),
      valueGetter: (p) => (isLine(p.data) && fig(p.data) ? p.data[phase].unitPriceE4.gross / 10_000 : null),
      valueFormatter: (p) => (p.value == null ? "" : money(Math.round(p.value * 100))),
      cellEditor: "agNumberCellEditor",
      cellEditorParams: { min: 0, precision: 4 },
      // a partial sponsor takes the VAT only on what it does not cover: a price with VAT cannot be worked back
      ...editableCell(commit, (v) => patchFigures({ unitGrossCost: asNumber(v) }), (line) => line[phase].figures?.sponsorType !== "partial"),
    },
    amountColumn("net", "NET COST", (a) => a.netCents),
    amountColumn("vat", "VAT", (a) => a.vatCents, 100),
    {
      colId: `${phase}.fund`,
      headerName: "CASH FROM",
      width: 200,
      cellClass: (p) => (isLine(p.data) && p.data[phase].shortCents > 0 ? "cell-negative" : undefined),
      tooltipValueGetter: (p) => fundTip(p.data, phase, lookups),
      valueGetter: (p) => {
        const shares = p.data?.[phase].shares ?? [];
        // with several funds each one shows what it pays
        return shares.length > 1 ? `${shares[0]!.fundName} (${money(shares[0]!.drawnCents)})` : (p.data?.[phase].fundName ?? "");
      },
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: { values: ["", ...lookups.funds[phase].map((f) => f.name)] },
      // choosing the first fund starts the list again: the other funds are chosen afterwards
      ...editableCell(commit, (v) =>
        patchFigures({ fundIds: blank(v) ? [] : [lookups.fundByName.get(String(v).toLowerCase())?.id].flatMap((id) => (id === undefined ? [] : [id])) }),
      ),
    },
    {
      colId: `${phase}.moreFunds`,
      headerName: "ALSO FROM",
      hide: !moreFunds[phase], // not there unless a fund of this project runs short
      width: 200,
      cellClass: (p) => (isLine(p.data) && p.data[phase].shortCents > 0 ? "cell-warning" : undefined),
      tooltipValueGetter: (p) => (isLine(p.data) && p.data[phase].shortCents > 0 ? SHORT_HINT : undefined),
      valueGetter: (p) =>
        (p.data?.[phase].shares ?? [])
          .slice(1)
          .map((share) => `${share.fundName} (${money(share.drawnCents)})`)
          .join(" + "),
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: (p: { data?: Row }) => ({
        values: ["", ...(isLine(p.data) ? companionNames(lookups, phase, p.data) : [])],
      }),
      // the box is there only while it is needed: the funds run short and another one fits, or the line
      // already has more than one (a blank choice takes the extra ones away)
      editable: (p) =>
        isLine(p.data) &&
        !p.node.rowPinned &&
        (p.data[phase].shares.length > 1 || (p.data[phase].shortCents > 0 && companionNames(lookups, phase, p.data).length > 0)),
      valueSetter: (p: ValueSetterParams<Row>) => {
        if (!isLine(p.data) || p.newValue === p.oldValue) return false; // closed without a choice
        const current = p.data[phase].figures?.fundIds ?? [];
        const wanted = String(p.newValue ?? "");
        const picked = lookups.fundByName.get(wanted.toLowerCase());
        // a blank choice takes the extra funds away, leaving the first; a fund is added after the others
        if (wanted === "") commit(p.data, patchFigures({ fundIds: current.slice(0, 1) }));
        else if (picked) commit(p.data, patchFigures({ fundIds: [...current, picked.id] }));
        return false;
      },
    },
    {
      colId: `${phase}.supplier`,
      headerName: "BOUGHT FROM",
      width: 150,
      valueGetter: (p) => p.data?.[phase].supplierName ?? "",
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: { values: ["", ...lookups.supplierNames] },
      ...editableCell(commit, (v) =>
        patchFigures({ supplierId: blank(v) ? null : (lookups.supplierIdByName.get(String(v).toLowerCase()) ?? null) }),
      ),
    },
    {
      colId: `${phase}.vatRate`,
      headerName: "VAT %",
      width: 90,
      // a sponsor brings its own rate; the rate is chosen on the line only for the team fund (or without a fund)
      valueGetter: (p) => {
        const f = fig(p.data);
        if (!f) return "";
        const rates = f.fundIds.length === 0 ? [f.vatRate] : f.fundIds.map((id) => ratesOf(lookups, id, f.vatRate));
        const shown = [...new Set(rates.filter((r) => r !== null))];
        return shown.map((r) => `${r}%`).join(" / ");
      },
      cellRenderer: (p: ICellRendererParams<Row>) => rateLabels(p.value),
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: { choices: rateChoices(lookups).map((c) => ({ ...c, value: c.value && c.label })) },
      ...editableCell(commit, (v) => patchFigures({ vatRate: blank(v) ? null : Number(String(v).replace("%", "")) })),
      editable: (p) => isLine(p.data) && !p.node.rowPinned && choosesOwnRate(lookups, fig(p.data)?.fundIds ?? []),
    },
    {
      ...amountColumn("outflow", "OUTFLOW", (a) => a.outflowCents, 118, true),
      headerClass: "sum",
      cellClass: ["calc", "sum"],
      // what the sponsor gives for free (a gift, or an old partial sponsor of the sheet) is not a column: it is explained here
      tooltipValueGetter: (p) => {
        const a = amountsOf(p.data);
        return a && a.sponsorCents > 0 ? `${money(a.grossCents)} with VAT - ${money(a.sponsorCents)} given for free by the sponsor` : undefined;
      },
    },
    {
      colId: `${phase}.purchaseDate`,
      headerName: "PURCHASE DATE",
      width: 130,
      valueGetter: (p) => fig(p.data)?.purchaseDate ?? null,
      valueFormatter: (p) => date(p.value),
      cellEditor: "agDateStringCellEditor",
      ...editableCell(commit, (v) => patchFigures({ purchaseDate: blank(v) ? null : String(v) })),
    },
    // EXPECTED is typed; ACTUAL is the day of the last arrival, filled in when all of it has arrived: only the inventory knows it
    ...(phase === "estimate" || lookups.arrivals
      ? [
          {
            colId: `${phase}.arrivalDate`,
            headerName: "ARRIVAL DATE",
            width: 125,
            valueGetter: (p) => p.data?.[phase].arrivalDate ?? null,
            valueFormatter: (p) => date(p.value),
            ...(phase === "estimate"
              ? { cellEditor: "agDateStringCellEditor", ...editableCell(commit, (v) => patchFigures({ arrivalDate: blank(v) ? null : String(v) })) }
              : { cellClass: "calc" }),
          } satisfies ColDef<Row>,
        ]
      : []),
    // Only what was bought can arrive: the inventory (PENDING) tells how much of it has.
    ...(phase === "actual" && lookups.arrivals ? [arrivalColumn] : []),
  ];
}

const arrivalColumn: ColDef<Row> = {
  colId: "actual.arrival",
  headerName: "ARRIVED",
  width: 150,
  cellClass: "calc",
  tooltipValueGetter: (p) => (isLine(p.data) && p.data.arrival.status !== "planned" ? arrivalTitle[p.data.arrival.status] : undefined),
  valueGetter: (p) => (isLine(p.data) ? `${p.data.arrival.status} ${p.data.arrival.receivedMilli}/${p.data.arrival.boughtMilli}` : ""),
  cellRenderer: (p: ICellRendererParams<Row>) => {
    const arrival = isLine(p.data) ? p.data.arrival : null;
    if (!arrival || arrival.status === "planned") return null;
    return (
      <span className="icon-row">
        <ArrivalPill status={arrival.status} />
        <span className="muted">{quantity(arrival.receivedMilli)}/{quantity(arrival.boughtMilli)}</span>
      </span>
    );
  },
};

type Columns = (ColDef<Row> | ColGroupDef<Row>)[];

/** The same columns for someone who may only look: nothing editable, no buttons. */
function readOnly(columns: Columns): Columns {
  return columns
    .filter((c) => !("colId" in c && (c.colId === "remove" || c.colId === "copy")))
    .map((c) => ("children" in c ? { ...c, children: readOnly(c.children as Columns) as ColDef<Row>[] } : { ...c, editable: false }));
}

/** The columns of a project grid, in the order of the old area sheets. */
/** The narrowest a column may get: the longest word of its header (headers wrap at spaces) plus room for the padding and the sort arrow. */
const headerMinWidth = (name: string) => Math.ceil(Math.max(...name.split(" ").map((word) => word.length)) * 8.2) + 46;

/** Columns are as wide as their content (the grid fits them); this keeps each from getting narrower than its header word. */
function withMinWidths(columns: Columns): Columns {
  return columns.map((c) =>
    "children" in c
      ? { ...c, children: withMinWidths(c.children as Columns) as ColDef<Row>[] }
      : c.headerName
        ? { minWidth: headerMinWidth(c.headerName), ...c }
        : c,
  );
}

const BLOCK_PREFIX = /^(estimate|actual)\./;

/** Puts on the heading of every column the text that explains it (`columnHelp`); a block's id has the phase in front of it. */
function withHelp(columns: Columns): Columns {
  return columns.map((c) => {
    if ("children" in c) return { ...c, headerTooltip: columnHelp(c.headerName ?? ""), children: withHelp(c.children as Columns) as ColDef<Row>[] };
    const id = c.colId ?? "";
    const phase = BLOCK_PREFIX.exec(id)?.[1] as Phase | undefined;
    return { ...c, headerTooltip: columnHelp(id.replace(BLOCK_PREFIX, ""), phase) };
  });
}

/** Per phase: whether the ALSO FROM column is shown, because some line of the project needs another fund (or already has one). */
export type MoreFunds = Record<Phase, boolean>;

export function needsMoreFunds(lines: CalcLine[]): MoreFunds {
  const needs = (phase: Phase) => lines.some((l) => l[phase].shortCents > 0 || l[phase].shares.length > 1);
  return { estimate: needs("estimate"), actual: needs("actual") };
}

/** Without the column of the copy buttons, when no line of the project can be copied. */
export const withCopy = (columns: Columns, any: boolean): Columns => (any ? columns : columns.filter((c) => !("colId" in c && c.colId === "copy")));

/** The columns of the phases that are shown: the group of a phase that is hidden goes (the download follows what is shown). */
export function withPhases(columns: Columns, phases: "both" | "estimate" | "actual"): Columns {
  if (phases === "both") return columns;
  const hidden = phases === "estimate" ? "ACTUAL" : "EXPECTED";
  return columns.filter((c) => !("children" in c && c.headerName === hidden));
}

export function areaColumns(
  lookups: GridLookups,
  commit: Commit,
  remove: (line: CalcLine) => void,
  copy: (line: CalcLine) => void,
  canEdit: boolean,
  moreFunds: MoreFunds,
  iconsInStatus: number,
): Columns {
  const columns = withMinWidths(withHelp(editableColumns(lookups, commit, remove, copy, moreFunds, iconsInStatus)));
  return canEdit ? columns : readOnly(columns);
}

function editableColumns(lookups: GridLookups, commit: Commit, remove: (line: CalcLine) => void, copy: (line: CalcLine) => void, moreFunds: MoreFunds, iconsInStatus: number): Columns {
  return [
    {
      colId: "status",
      headerName: "",
      // a fixed width (not fitted to the icons): it does not jump when a flag comes or goes
      width: statusWidth(iconsInStatus),
      suppressAutoSize: true,
      pinned: "left",
      sortable: false,
      tooltipValueGetter: (p) => statusTip(p.data, lookups.arrivals),
      cellRenderer: (p: ICellRendererParams<Row>) => {
        const row = p.data;
        if (!isLine(row)) return null;
        return (
          <span className="icon-row" aria-label={statusTip(row, lookups.arrivals)}>
            {statusIcons(row, lookups.arrivals).map(({ key, icon, tone }) => (
              <span key={key} className={`tone-${tone}`}>
                <FontAwesomeIcon icon={icon} />
              </span>
            ))}
          </span>
        );
      },
    },
    {
      colId: "item",
      headerName: "ITEM",
      width: 240,
      maxWidth: 320,
      pinned: "left",
      valueGetter: (p) => p.data?.item ?? "",
      cellStyle: (p) => (p.node.rowPinned ? { fontWeight: 700 } : undefined),
      ...editableCell(commit, (v) => ({ item: String(v ?? "").trim() })),
      valueSetter: (p) => {
        const text = String(p.newValue ?? "").trim();
        if (isLine(p.data) && text !== "") commit(p.data, { item: text });
        return false;
      },
    },
    // what was bought, beside the item: the make and the model, free text
    {
      colId: "brand",
      headerName: "BRAND",
      width: 140,
      valueGetter: (p) => (isLine(p.data) ? (p.data.brand ?? "") : ""),
      ...editableCell(commit, (v) => ({ brand: blank(v) ? null : String(v).trim() })),
    },
    {
      colId: "model",
      headerName: "MODEL",
      width: 140,
      valueGetter: (p) => (isLine(p.data) ? (p.data.model ?? "") : ""),
      ...editableCell(commit, (v) => ({ model: blank(v) ? null : String(v).trim() })),
    },
    {
      colId: "category",
      headerName: "CATEGORY",
      width: 140,
      valueGetter: (p) => (isLine(p.data) ? (p.data.category ?? "") : ""),
      cellRenderer: (p: ICellRendererParams<Row>) => <Label kind="category" value={p.value} name={p.value} />,
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: { choices: choicesWithNone(lookups.labels, "category", namesOf(lookups.categories)) },
      ...editableCell(commit, (v) => ({ category: blank(v) ? null : String(v) })),
    },
    {
      colId: "priority",
      headerName: "PRIORITY",
      width: 110,
      valueGetter: (p) => (isLine(p.data) ? (p.data.priority ?? "") : ""),
      cellRenderer: (p: ICellRendererParams<Row>) => <Label kind="priority" value={p.value} name={p.value} />,
      cellEditor: SearchSelectEditor,
      cellEditorPopup: true,
      suppressKeyboardEvent: keysForSearch,
      cellEditorParams: { choices: choicesWithNone(lookups.labels, "priority", namesOf(lookups.priorities)) },
      ...editableCell(commit, (v) => ({ priority: blank(v) ? null : String(v) })),
    },
    {
      colId: "car",
      headerName: "CAR",
      width: 130,
      // the car of the season is grey, a car chosen on the line stands out
      tooltipValueGetter: (p) =>
        isLine(p.data) ? (p.data.carSeasonId === null ? "The car of this season" : "Bought for the car of another season") : undefined,
      valueGetter: (p) => {
        const season = isLine(p.data) ? carSeasonOf(lookups, p.data) : undefined;
        return season ? carLabel(season) : "";
      },
      cellRenderer: (p: ICellRendererParams<Row>) => {
        const season = isLine(p.data) ? carSeasonOf(lookups, p.data) : undefined;
        if (!season || !isLine(p.data)) return null;
        return p.data.carSeasonId === null ? <span className="muted">{season.car}</span> : <span className="pill car">{season.car}</span>;
      },
      cellEditor: "agSelectCellEditor",
      cellEditorParams: { values: lookups.cars.map(carLabel) },
      ...editableCell(commit, (v) => {
        const chosen = lookups.cars.find((s) => carLabel(s) === v);
        return chosen ? { carSeasonId: chosen.id === lookups.seasonId ? null : chosen.id } : {};
      }),
    },
    {
      headerName: "EXPECTED",
      headerClass: ["phase-estimate", "phase-start"],
      children: phaseColumns("estimate", lookups, commit, moreFunds),
    },
    {
      headerName: "ACTUAL",
      headerClass: ["phase-actual", "phase-start"],
      children: phaseColumns("actual", lookups, commit, moreFunds),
    },
    {
      colId: "note",
      headerName: "NOTE",
      width: 220,
      maxWidth: 260,
      valueGetter: (p) => (isLine(p.data) ? (p.data.note ?? "") : ""),
      ...editableCell(commit, (v) => ({ note: blank(v) ? null : String(v) })),
    },
    {
      colId: "copy",
      headerName: "",
      width: 48,
      pinned: "right",
      sortable: false,
      tooltipValueGetter: (p) => (isLine(p.data) && canCopyToActual(p.data) ? "Copy EXPECTED to ACTUAL" : undefined),
      cellRenderer: (p: ICellRendererParams<Row>) =>
        isLine(p.data) && canCopyToActual(p.data) ? (
          <button className="icon-btn" aria-label="Copy EXPECTED to ACTUAL" onClick={() => copy(p.data as CalcLine)}>
            <FontAwesomeIcon icon={faCopy} />
          </button>
        ) : null,
    },
    {
      colId: "remove",
      headerName: "",
      width: 48,
      pinned: "right",
      sortable: false,
      tooltipValueGetter: (p) => (isLine(p.data) ? "Delete this line" : undefined),
      cellRenderer: (p: ICellRendererParams<Row>) =>
        isLine(p.data) ? (
          <button className="icon-btn danger" aria-label="Delete line" onClick={() => remove(p.data as CalcLine)}>
            <FontAwesomeIcon icon={faTrash} />
          </button>
        ) : null,
    },
  ];
}
