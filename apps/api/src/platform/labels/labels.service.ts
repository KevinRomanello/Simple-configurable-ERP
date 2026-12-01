import { and, eq } from "drizzle-orm";
import { contracts } from "../../core/contracts";
import { invalid, notFound } from "../../core/errors";
import { runWrite } from "../../core/tx";
import { db } from "../../db/client";
import { label } from "../../db/schema/platform";
import { getCurrentUser, requireAdmin } from "../auth/auth.service";
import { currentActive, LABEL_COLORS, labelKinds, type LabelColor, type LabelKind } from "../platform.public";
import "./labels.kinds";

// The labels (docs/etichette.md): the values the site shows as a coloured pill. Their owners declare them; here is what an admin chose for
// them, the colour and, for a value that is in the code, the name. Everybody reads them, only an admin changes them.

type Row = typeof label.$inferSelect;

/** The colour an entry of a list starts with: the same at every reading, and another one for the entry after it. */
function startColor(key: string): LabelColor {
  const wheel: LabelColor[] = ["blue", "amber", "green", "violet", "orange", "teal", "pink", "lime", "sky", "red", "purple"];
  return wheel[(Number(key) - 1) % wheel.length]!;
}

/** The values of a kind as the site shows them: `key` names one to change it, `ref` is what the rows that use it hold. */
async function valuesOf(kind: LabelKind, chosen: Map<string, Row>) {
  if (kind.fixed) {
    return kind.fixed.map((v) => {
      const row = chosen.get(v.key);
      return { key: v.key, ref: v.key, name: row?.name ?? v.name, color: row?.color ?? v.color };
    });
  }
  // an entry that is gone leaves its colour behind: it is not told (and the names of a list are the list's to tell)
  const refs = kind.refs ? [...(await kind.refs(db))] : [];
  return refs.map(([key, ref]) => {
    const row = chosen.get(key);
    return { key, ref, name: null, color: row ? row.color : startColor(key) };
  });
}

/** GET /api/labels: the colours there are, and the labels of the modules that are on. */
export async function listLabels() {
  const kinds = contracts.declared(labelKinds, currentActive());
  const rows = await db.select().from(label);
  return {
    colors: LABEL_COLORS,
    kinds: await Promise.all(
      kinds.map(async (kind) => {
        const chosen = new Map(rows.filter((r) => r.kind === kind.kind).map((r) => [r.key, r]));
        return { kind: kind.kind, title: kind.title, fixed: kind.fixed !== undefined, values: await valuesOf(kind, chosen) };
      }),
    ),
  };
}

export interface LabelInput {
  /** null: the colour it starts with, for a state; no colour, for an entry of a list. */
  color?: LabelColor | null;
  /** null: the name it starts with. */
  name?: string | null;
}

/** Changes the colour of a value or, when it is in the code, its name; what is left out stays as it is. */
export async function setLabel(kind: string, key: string, input: LabelInput) {
  const actor = await getCurrentUser();
  requireAdmin(actor);
  const declared = contracts.declared(labelKinds, currentActive()).find((k) => k.kind === kind);
  const value = declared?.fixed?.find((v) => v.key === key);
  if (!declared || (declared.fixed ? !value : !/^\d{1,10}$/.test(key))) throw notFound("Label");
  if (input.name != null && !declared.fixed) throw invalid("The name of an entry is changed in its list");
  await runWrite(actor, async (tx) => {
    const same = and(eq(label.kind, kind), eq(label.key, key));
    const keep = (next: { name: string | null; color: string | null }) =>
      tx.insert(label).values({ kind, key, ...next }).onConflictDoUpdate({ target: [label.kind, label.key], set: next });
    if (!value) {
      // an entry of a list: having no colour is a choice too, kept like a colour
      if (input.color !== undefined) await keep({ name: null, color: input.color });
      return;
    }
    const [current] = await tx.select().from(label).where(same).for("update");
    const name = input.name === undefined ? (current?.name ?? null) : input.name;
    const color = input.color === undefined ? (current?.color ?? null) : input.color;
    // what is as its owner declares it has no row
    const next = { name: name === value.name ? null : name, color: color === value.color ? null : color };
    if (next.name === null && next.color === null) await tx.delete(label).where(same);
    else await keep(next);
  });
}
