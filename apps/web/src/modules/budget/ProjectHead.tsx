import { faCheck, faChevronDown, faChevronRight, faCopy, faGripVertical, faPen, faPlus, faTrash, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useState, type HTMLAttributes } from "react";
import { budgetApi } from "./api";
import { canCopyToActual, useCopyToActual } from "./copyToActual";
import type { AreaSheet } from "../../core/calcTypes";
import { Button, IconButton } from "../../core/Button";
import { money } from "../../core/format";
import { useAction } from "../../core/useAction";

export type SheetProject = AreaSheet["projects"][number];

/**
 * The heading of a project of the budget, the same in the compact view and over the grid: the handle that moves it, the arrow that closes
 * it, its name and owner (which can be changed), what it costs (always in sight), and the commands on it.
 */
export function ProjectHead({ project, canEdit, closed, onToggle, handle, adding, onAdd }: {
  project: SheetProject;
  canEdit: boolean;
  closed: boolean;
  onToggle: () => void;
  /** The events of the handle that moves the project (none when it is the only one). */
  handle: HTMLAttributes<HTMLButtonElement> | null;
  /** The form of a new line is open. */
  adding: boolean;
  onAdd: () => void;
}) {
  const act = useAction();
  const copyToActual = useCopyToActual();
  const toCopy = project.lines.filter(canCopyToActual);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [owner, setOwner] = useState(project.ownerName ?? "");

  const save = async () => {
    if (await act(() => budgetApi.updateProject(project.id, { name: name.trim(), ownerName: owner.trim() || null }))) setEditing(false);
  };
  const remove = () => {
    const count = project.lines.length;
    if (window.confirm(`Delete project "${project.name}" with all its ${count} ${count === 1 ? "line" : "lines"}?`)) {
      void act(() => budgetApi.deleteProject(project.id));
    }
  };

  return (
    <>
      {editing ? (
        <>
          <input className="input small edit-name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
          <input className="input small edit-owner" value={owner} placeholder="Owner" onChange={(e) => setOwner(e.target.value)} aria-label="Project owner" />
          <IconButton icon={faCheck} label="Save" onClick={save} />
          <IconButton icon={faXmark} label="Cancel" onClick={() => setEditing(false)} />
        </>
      ) : (
        <>
          {handle && <IconButton icon={faGripVertical} className="drag-handle" label={`Drag to move ${project.name} (or use the up and down arrow keys)`} {...handle} />}
          <IconButton icon={closed ? faChevronRight : faChevronDown} label={`${closed ? "Open" : "Close"} ${project.name}`} aria-expanded={!closed} onClick={onToggle} />
          <h2>{project.name}</h2>
          {project.ownerName && <span className="owner">{project.ownerName}</span>}
          {canEdit && <IconButton icon={faPen} label="Rename project" onClick={() => setEditing(true)} />}
        </>
      )}
      <span className="spacer" />
      <span className="project-end">
        {/* the subtotal of the project, always in sight (what the team pays out of its own money, the OUTFLOW of the subtotal row) */}
        <span className="project-sums" title="What the team pays out of its own money (the subtotal, OUTFLOW)">
          <span>EXPECTED <strong>{money(project.subtotal.estimate.outflowCents)}</strong></span>
          <span>ACTUAL <strong>{money(project.subtotal.actual.outflowCents)}</strong></span>
        </span>
        {canEdit && !editing && toCopy.length > 0 && (
          <Button small variant="ghost" icon={faCopy} title="Copies EXPECTED into ACTUAL, everything in one go, on the lines that are not bought yet" onClick={() => void copyToActual(toCopy)}>
            Copy to ACTUAL ({toCopy.length})
          </Button>
        )}
        {canEdit && !editing && <Button small variant="ghost" icon={adding ? undefined : faPlus} onClick={onAdd}>{adding ? "Close" : "Add item"}</Button>}
        {canEdit && <IconButton icon={faTrash} label="Delete project" danger onClick={remove} />}
      </span>
    </>
  );
}
