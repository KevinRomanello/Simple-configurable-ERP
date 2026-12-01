import type { ReactNode } from "react";

/** A value as a coloured label (docs/etichette.md). `color` is one of the palette (theme/tokens.css); without one it is plain text. */
export function Tag({ color, title, children }: { color: string | null | undefined; title?: string; children: ReactNode }) {
  if (!color) return <span title={title}>{children}</span>;
  return <span className={`pill c-${color}`} title={title}>{children}</span>;
}
