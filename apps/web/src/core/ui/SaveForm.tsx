import { createContext, useContext, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Button } from "../Button";
import { useOneAtATime } from "../oneAtATime";

const Saving = createContext(false);

/**
 * Every form that saves (a FormPanel is one). `onSave` returns the promise of the save: while it is going, the button and Enter do
 * nothing more, and the SaveButton says «Saving…».
 */
export function SaveForm({ onSave, className, children }: { onSave: () => unknown; className?: string; children: ReactNode }) {
  const [saving, once] = useOneAtATime();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void once(onSave);
  };
  return (
    <form className={className} onSubmit={submit}>
      <Saving value={saving}>{children}</Saving>
    </form>
  );
}

/** The button that sends a SaveForm: off while it cannot be pressed and while the form saves. */
export function SaveButton({ disabled, children, ...rest }: Omit<ComponentProps<typeof Button>, "type">) {
  const saving = useContext(Saving);
  return (
    <Button {...rest} type="submit" disabled={disabled || saving}>
      {saving ? "Saving…" : children}
    </Button>
  );
}
