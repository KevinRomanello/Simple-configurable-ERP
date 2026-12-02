import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import type { ButtonHTMLAttributes, MouseEvent, MouseEventHandler } from "react";
import { useOneAtATime } from "./oneAtATime";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconDefinition;
  variant?: "primary" | "ghost";
  small?: boolean;
}

/** A click that saves returns the promise of the save: while it is going the button is off, so that pressed twice it saves once. */
function useOneClick(onClick: MouseEventHandler<HTMLButtonElement> | undefined) {
  const [busy, once] = useOneAtATime();
  return [busy, onClick && ((event: MouseEvent<HTMLButtonElement>) => void once(() => onClick(event)))] as const;
}

/** The pill button of the design system. */
export function Button({ icon, variant = "primary", small, className, children, onClick, disabled, ...rest }: Props) {
  const classes = ["btn", variant === "ghost" ? "ghost" : "", small ? "small" : "", className ?? ""];
  const [busy, click] = useOneClick(onClick);
  return (
    <button type="button" className={classes.filter(Boolean).join(" ")} {...rest} onClick={click} disabled={disabled || busy}>
      {icon && <FontAwesomeIcon icon={icon} />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconDefinition;
  label: string;
  danger?: boolean;
  /** The action does not apply to this row: its place stays empty, so that the icons of every row line up. */
  absent?: boolean;
}

export function IconButton({ icon, label, danger, absent, className, onClick, disabled, ...rest }: IconButtonProps) {
  const classes = ["icon-btn", danger ? "danger" : "", absent ? "absent" : "", className ?? ""];
  const [busy, click] = useOneClick(onClick);
  return (
    <button type="button" className={classes.filter(Boolean).join(" ")} title={label} aria-label={label} {...(absent ? { tabIndex: -1, "aria-hidden": true } : {})} {...rest} onClick={click} disabled={absent || disabled || busy}>
      <FontAwesomeIcon icon={icon} />
    </button>
  );
}
