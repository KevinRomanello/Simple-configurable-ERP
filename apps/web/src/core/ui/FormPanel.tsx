import { faPlus } from "@fortawesome/free-solid-svg-icons";
import type { ReactNode } from "react";
import { Button } from "../Button";
import { FormActions } from "./FormActions";
import { Panel } from "./Panel";
import { SaveButton, SaveForm } from "./SaveForm";

/**
 * The box of a form that adds something: title (with its explanation, if needed, behind an ⓘ), the fields and,
 * last, the same two buttons everywhere (the one that adds, and Cancel). `layout="inline"` puts
 * the fields and the buttons on one row; `"stack"` for a longer form (fields in rows or sections). Inside the panel of an
 * action (`RowAction`) it has no box of its own and its buttons are the bar at the bottom of the panel.
 */
export function FormPanel({ title, description, submitLabel, canSubmit = true, onSubmit, onCancel, layout = "inline", children }: {
  title: ReactNode;
  description?: ReactNode;
  submitLabel: string;
  canSubmit?: boolean;
  onSubmit: () => void | Promise<void>;
  onCancel: () => void;
  layout?: "inline" | "stack";
  children: ReactNode;
}) {
  return (
    <Panel title={title} help={description} className="form-panel">
      <SaveForm className={layout === "inline" ? "inline-form" : "stack tight"} onSave={() => (canSubmit ? onSubmit() : undefined)}>
        {children}
        <FormActions>
          <SaveButton small icon={faPlus} disabled={!canSubmit}>{submitLabel}</SaveButton>
          <Button small variant="ghost" onClick={onCancel}>Cancel</Button>
        </FormActions>
      </SaveForm>
    </Panel>
  );
}
