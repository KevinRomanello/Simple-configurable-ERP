import { faChevronDown, faChevronRight, faCopy } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Fragment, useEffect, useRef, type HTMLAttributes } from "react";
import { useSearchParams } from "react-router";
import type { CalcLine, Phase } from "../../core/calcTypes";
import { IconButton } from "../../core/Button";
import { useExportBlock } from "../../core/ExportBlocks";
import type { Table as ExportTable } from "../../core/export/table";
import { HelpTh, SortTh } from "../../core/SortTh";
import { useSort, type SortState } from "../../core/sort";
import { SCREEN, useMaxWidth } from "../../core/screen";
import { useSlot } from "../../core/slots";
import { useRemembered } from "../../core/useDraft";
import { RowAction, Table } from "../../core/ui";
import { statusIcons, type GridLookups } from "./areaColumns";
import { columnHelp } from "./columnHelp";
import { canCopyToActual, useCopyToActual } from "./copyToActual";
import { compactColumn, compactColumnIds, type CompactColumnId, type Known } from "./compactColumns";
import { EditLine, LineFacts } from "./LineDetail";
import { Label } from "../../platform/labels";
import { lineState } from "./lineState";
import { NewLine } from "./NewLine";
import { ProjectHead, type SheetProject } from "./ProjectHead";
import { arrivals, payments } from "./slots";

const PHASE_NAME: Record<Phase, string> = { estimate: "EXPECTED", actual: "ACTUAL" };

/** Where the width of each column starts from; the name takes what is left, and the person can drag them. */
const WIDTH: Record<CompactColumnId, string> = {
  item: "",
  brand: "11%",
  model: "11%",
  "estimate.quantity": "80px",
  "estimate.outflow": "118px",
  "actual.quantity": "80px",
  "actual.outflow": "118px",
  state: "170px",
};

/** The icons the state does not already say: what is wrong with the line. */
const PROBLEMS = ["incomplete", "short", "over", "make"];

/**
 * The projects of an area at a glance: a row per line with its name, its quantities and its totals, the same columns for every project
 * under one heading; a click on a row opens everything else of the line under it. A box per project. `fullTable` gives every column of
 * the sheet, for the Download. docs/stile-interfaccia.md, «Il budget compatto»
 */
export function CompactBudget({ areaCode, projects, lookups, canEdit, closed, onToggle, dragging, boxProps, boxClass, handle, onRemove, fullTable }: {
  areaCode: string;
  projects: SheetProject[];
  lookups: GridLookups;
  canEdit: boolean;
  closed: (projectId: number) => boolean;
  onToggle: (projectId: number) => void;
  /** A project is in hand: every project is folded to its heading, so that they all fit on the screen. */
  dragging: boolean;
  /** What lets the drag find the box of a project, and how it looks while one is in hand. */
  boxProps: (projectId: number) => object;
  boxClass: (projectId: number) => string;
  handle: (projectId: number) => HTMLAttributes<HTMLButtonElement> | null;
  onRemove: (line: CalcLine) => void;
  fullTable: (project: SheetProject, lines: CalcLine[]) => ExportTable;
}) {
  const known: Known = { payments: useSlot(payments).length > 0, arrivals: useSlot(arrivals).length > 0 };
  // on a tablet the make and the model go under the name: their columns have no room
  const tablet = useMaxWidth(SCREEN.tablet);
  const ids = compactColumnIds().filter((id) => !(tablet && (id === "brand" || id === "model")));
  const sort = useSort<CalcLine>(Object.fromEntries(ids.map((id) => [id, (line: CalcLine) => compactColumn(id).sort(line, known)])));
  // one line and one form of a new line open at a time, remembered with what was written in them
  const [open, setOpen] = useRemembered<number | null>(`compact-line:${areaCode}`, null, (id) => (id === null ? null : `line-edit:${id}`));
  const [adding, setAdding] = useRemembered<number | null>(`compact-new:${areaCode}`, null, (id) => (id === null ? null : `new-line:${id}`));

  // a line asked for with the address (the quick search): opened, in its project, and brought in sight
  const asked = Number(useSearchParams()[0].get("line")) || null;
  useEffect(() => {
    const project = asked === null ? undefined : projects.find((p) => p.lines.some((l) => l.id === asked));
    if (!project) return;
    if (closed(project.id)) onToggle(project.id);
    setOpen(asked);
    // once it is drawn
    requestAnimationFrame(() => document.getElementById(`line-${asked}`)?.scrollIntoView({ block: "center" }));
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Table className="compact" cols={["44px", ...ids.map((id) => WIDTH[id])]}>
      <CompactHeading ids={ids} sort={sort} />
      {projects.map((project) => (
        <CompactProject
          key={project.id} project={project} ids={ids} known={known} lookups={lookups} canEdit={canEdit} tablet={tablet}
          lines={sort.sorted(project.lines)} folded={dragging} closed={closed(project.id)} onToggle={() => onToggle(project.id)}
          boxProps={boxProps(project.id)} boxClass={boxClass(project.id)} handle={handle(project.id)}
          openLine={open} onOpenLine={setOpen} adding={adding === project.id} onAdding={(on) => setAdding(on ? project.id : null)}
          onRemove={onRemove} fullTable={fullTable}
        />
      ))}
    </Table>
  );
}

/** The one heading of all the projects: the name of each phase over its columns; every column can be sorted by, and says what it is. */
function CompactHeading({ ids, sort }: { ids: CompactColumnId[]; sort: { state: SortState | null; toggle: (key: string) => void } }) {
  const first = (id: CompactColumnId, i: number) => compactColumn(id).phase !== undefined && compactColumn(ids[i - 1] ?? id).phase !== compactColumn(id).phase;
  const heading = (id: CompactColumnId, i: number, rowSpan?: number) => (
    <SortTh key={id} sort={sort} by={id} rowSpan={rowSpan} help={columnHelp(id.replace(/^(estimate|actual)\./, ""), compactColumn(id).phase)} className={[compactColumn(id).num && "num", first(id, i) && "group-start"].filter(Boolean).join(" ") || undefined}>
      {compactColumn(id).header}
    </SortTh>
  );
  return (
    <thead>
      <tr>
        <th rowSpan={2} aria-label="Open" />
        {ids.map((id, i) => {
          const { phase } = compactColumn(id);
          if (!phase) return heading(id, i, 2);
          if (!first(id, i)) return null;
          return (
            <HelpTh key={id} colSpan={ids.filter((other) => compactColumn(other).phase === phase).length} className={`phase-${phase} group-start`} help={columnHelp(PHASE_NAME[phase])}>
              {PHASE_NAME[phase]}
            </HelpTh>
          );
        })}
      </tr>
      <tr>{ids.map((id, i) => (compactColumn(id).phase ? heading(id, i) : null))}</tr>
    </thead>
  );
}

function CompactProject({ project, ids, known, lookups, canEdit, tablet, lines, folded, closed, onToggle, boxProps, boxClass, handle, openLine, onOpenLine, adding, onAdding, onRemove, fullTable }: {
  project: SheetProject;
  ids: CompactColumnId[];
  known: Known;
  lookups: GridLookups;
  canEdit: boolean;
  tablet: boolean;
  lines: CalcLine[];
  folded: boolean;
  closed: boolean;
  onToggle: () => void;
  boxProps: object;
  boxClass: string;
  handle: HTMLAttributes<HTMLButtonElement> | null;
  openLine: number | null;
  onOpenLine: (lineId: number | null) => void;
  adding: boolean;
  onAdding: (on: boolean) => void;
  onRemove: (line: CalcLine) => void;
  fullTable: (project: SheetProject, lines: CalcLine[]) => ExportTable;
}) {
  const body = useRef<HTMLTableSectionElement>(null);
  // the file has every column of the sheet, and a closed project all its lines
  useExportBlock({ title: project.name, kind: "table", element: () => body.current, collect: () => ({ kind: "table", table: fullTable(project, lines) }) });
  const copyToActual = useCopyToActual();
  const columns = ids.length + 1;
  const shown = !closed && !folded;

  return (
    <tbody ref={body} className={`project-body ${boxClass}`.trim()} {...boxProps}>
      <tr className="gap" aria-hidden="true"><td colSpan={columns} /></tr>
      <tr className="project-row">
        <td colSpan={columns}>
          <div className="panel-head">
            <ProjectHead project={project} canEdit={canEdit} closed={closed} onToggle={onToggle} handle={handle} adding={adding && !closed}
              onAdd={() => {
                if (closed) onToggle();
                onAdding(closed || !adding);
              }} />
          </div>
        </td>
      </tr>
      {shown && lines.length === 0 && !adding && (
        <tr>
          <td colSpan={columns} className="project-empty">No lines yet{canEdit ? ": Add item writes the first one." : "."}</td>
        </tr>
      )}
      {shown && lines.map((line) => {
        const isOpen = openLine === line.id;
        const toggle = () => onOpenLine(isOpen ? null : line.id);
        return (
          <Fragment key={line.id}>
            <tr
              id={`line-${line.id}`}
              className={`line-row${isOpen ? " row-selected" : ""}`}
              // the whole row opens the line, but selecting its text to copy it is not a click
              onClick={() => window.getSelection()?.toString() === "" && toggle()}
            >
              <td className="line-arrow">
                <IconButton icon={isOpen ? faChevronDown : faChevronRight} label={`${isOpen ? "Close" : "Open"} ${line.item}`} aria-expanded={isOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle();
                  }} />
              </td>
              {ids.map((id, i) => (
                <td key={id} className={cellClass(id, ids[i - 1], line)}>{cell(id, line, known, lookups, tablet, canEdit && canCopyToActual(line) ? () => void copyToActual([line]) : undefined)}</td>
              ))}
            </tr>
            {isOpen && (
              <RowAction colSpan={columns} eyebrow={canEdit ? "Change line" : "Line"} title={line.item} onClose={() => onOpenLine(null)}>
                {canEdit ? <EditLine key={line.id} line={line} lookups={lookups} onDone={() => onOpenLine(null)} onRemove={() => onRemove(line)} /> : <LineFacts line={line} lookups={lookups} />}
              </RowAction>
            )}
          </Fragment>
        );
      })}
      {shown && adding && canEdit && (
        <RowAction colSpan={columns} eyebrow="New item" title={project.name} onClose={() => onAdding(false)}>
          <NewLine project={project} lookups={lookups} onDone={() => onAdding(false)} />
        </RowAction>
      )}
    </tbody>
  );
}

function cellClass(id: CompactColumnId, before: CompactColumnId | undefined, line: CalcLine): string | undefined {
  const { num, phase } = compactColumn(id);
  return (
    [
      num && "num",
      phase && (!before || compactColumn(before).phase !== phase) && "group-start",
      id === "item" && "bold",
      id.endsWith(".outflow") && "bold",
      // the funds cannot cover this phase of the line
      id.endsWith(".outflow") && phase && line[phase].shortCents > 0 && "cell-negative",
    ].filter(Boolean).join(" ") || undefined
  );
}

function cell(id: CompactColumnId, line: CalcLine, known: Known, lookups: GridLookups, tablet: boolean, onCopy?: () => void) {
  if (id === "state") {
    return (
      <span className="icon-row">
        {lineState(line, known).map((s) => <Label key={s.kind} kind={s.kind} value={s.value} title={s.title} />)}
        {onCopy && (
          <IconButton icon={faCopy} label={`Copy ${line.item} from EXPECTED to ACTUAL`}
            onClick={(e) => {
              // the row under it opens the line
              e.stopPropagation();
              onCopy();
            }} />
        )}
      </span>
    );
  }
  const text = compactColumn(id).text(line, known);
  if (id !== "item") return text;
  const problems = statusIcons(line, lookups.arrivals).filter((icon) => PROBLEMS.includes(icon.key));
  return (
    <>
      <span className="line-name">
        {text}
        {problems.length > 0 && (
          <span className="icon-row" title={problems.map((p) => p.tip).join("\n")}>
            {problems.map(({ key, icon, tone }) => <FontAwesomeIcon key={key} icon={icon} className={`tone-${tone}`} />)}
          </span>
        )}
      </span>
      {tablet && (line.brand || line.model) && <span className="line-make">{[line.brand, line.model].filter(Boolean).join(" ")}</span>}
    </>
  );
}
