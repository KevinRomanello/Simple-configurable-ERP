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

/** The values of a kind as the site shows them: `key` names one to change it, `ref` is what the rows that use it hold. */
async function valuesOf(kind: LabelKind, chosen: Map<string, Row>) {
  if (kind.fixed) {
    return kind.fixed.map((v) => {
      const row = chosen.get(v.key);
      return { key: v.key, ref: v.key, name: row?.name ?? v.name, color: row?.color ?? v.color };
    });
  }
  const refs = kind.refs && (await kind.refs(db));
  // an entry that is gone leaves its colour behind: it is not told (and the names of a list are the list's to tell)
  return [...chosen.values()].flatMap((row) => {
    const ref = refs ? refs.get(row.key) : row.key;
    return ref === undefined || row.color === null ? [] : [{ key: row.key, ref, name: null, color: row.color }];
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
  /** null: the colour it starts with (a list starts with none). */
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
    const [current] = await tx.select().from(label).where(same).for("update");
    const name = input.name === undefined ? (current?.name ?? null) : input.name;
    const color = input.color === undefined ? (current?.color ?? null) : input.color;
    // what is as its owner declares it has no row
    const next = { name: name === value?.name ? null : name, color: color === (value?.color ?? null) ? null : color };
    if (next.name === null && next.color === null) await tx.delete(label).where(same);
    else await tx.insert(label).values({ kind, key, ...next }).onConflictDoUpdate({ target: [label.kind, label.key], set: next });
  });
}
