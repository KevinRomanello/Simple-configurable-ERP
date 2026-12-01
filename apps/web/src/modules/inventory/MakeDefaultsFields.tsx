import type { MakeDefaults, InventoryLookups } from "./inventory";
import { SearchSelect } from "../../core/SearchSelect";
import { useLabels } from "../../platform/labels";
import { placeChoices } from "./places";
import { Field } from "../../core/ui";
import { useProjects } from "./projects";

/**
 * What «Make new» starts from, set once when the thing is created (and changed on the item): the project the pieces are
 * made for and the place (and spot) the pieces are put in. All optional here; the form that makes some asks for what is
 * still missing. The parts are taken from wherever they are. docs/inventario.md, §21. `required`: the fields of the form
 * that makes some (the project and the place have to be chosen), not of the item.
 */
export function MakeDefaultsFields({ value, onChange, lookups, idPrefix = "make", required = false }: {
  value: MakeDefaults;
  onChange: (change: Partial<MakeDefaults>) => void;
  lookups: InventoryLookups;
  idPrefix?: string;
  required?: boolean;
}) {
  const none = required ? "Choose…" : "(choose each time)";
  const projects = useProjects();
  const labels = useLabels();

  return (
    <div className="form-grid">
      {!required && <div className="wide filter-title">When the team makes it</div>}
      {/* without the budget there are no projects: the pieces are made for none */}
      {projects.available && (
        <Field label="For project" htmlFor={`${idPrefix}-project`}>
          <SearchSelect
            id={`${idPrefix}-project`}
            value={value.projectId}
            onChange={(projectId) => onChange({ projectId })}
            choices={[{ value: "", label: none }, ...(projects.data ?? []).map((p) => ({ value: String(p.id), label: `${p.areaName}: ${p.name}` }))]}
          />
        </Field>
      )}
      <Field label="Put the pieces in" htmlFor={`${idPrefix}-to`}>
        <SearchSelect id={`${idPrefix}-to`} value={value.to} onChange={(to) => onChange({ to })} choices={[...(required ? [] : [{ value: "", label: none }]), ...placeChoices(labels, lookups.locations)]} />
      </Field>
      <Field label="Exactly" htmlFor={`${idPrefix}-spot`}>
        <input id={`${idPrefix}-spot`} className="input small" maxLength={100} placeholder="Optional" value={value.spot} onChange={(e) => onChange({ spot: e.target.value })} />
      </Field>
    </div>
  );
}
