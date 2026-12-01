import { SPONSOR_TYPES } from "@erp/calc";
import { z } from "zod";
import { decimal, id, isoDate, LIMITS, longText, lookupCode, optionalText, shortText, version } from "../../core/validation";

// Input shapes of the budget endpoints. In `figures` every field is optional: a missing field is
// left as it is, `null` clears it (`fundIds`: an empty list). Money and quantities are decimals in
// euros / units.
export const figuresInput = z
  .object({
    quantity: decimal(3, LIMITS.quantity),
    unitNetCost: decimal(4, LIMITS.unitCost),
    /** The price typed with the VAT in it: the one of the two prices that is kept is the one sent (not both). */
    unitGrossCost: decimal(4, LIMITS.unitCost),
    sponsorType: z.enum(SPONSOR_TYPES).nullable(),
    sponsorValue: decimal(2, LIMITS.netCost).nullable(),
    vatRate: z.number().min(0).max(100).nullable(),
    fundIds: z.array(id).max(LIMITS.fundsPerLine),
    supplierId: id.nullable(),
    purchaseDate: isoDate.nullable(),
    arrivalDate: isoDate.nullable(),
  })
  .partial();
export type FiguresInput = z.infer<typeof figuresInput>;

const figuresByPhase = z.object({ estimate: figuresInput, actual: figuresInput }).partial();

const lineFields = {
  item: shortText(500),
  /** The make and the model of what is bought: free text, an empty one means nothing. */
  brand: optionalText(200),
  model: optionalText(200),
  category: lookupCode.nullable(),
  priority: lookupCode.nullable(),
  note: longText.nullable(),
  /** The car of another season the line is bought for; null = the car of its own season. */
  carSeasonId: id.nullable(),
  figures: figuresByPhase,
};

export const createProjectInput = z.object({
  areaCode: lookupCode,
  name: shortText(),
  ownerName: shortText().nullish(),
});
export const updateProjectInput = z
  .object({ name: shortText(), ownerName: shortText().nullable() })
  .partial();

export const createLineInput = z.object({ item: lineFields.item }).extend({
  brand: lineFields.brand.optional(),
  model: lineFields.model.optional(),
  category: lineFields.category.optional(),
  priority: lineFields.priority.optional(),
  note: lineFields.note.optional(),
  carSeasonId: lineFields.carSeasonId.optional(),
  figures: lineFields.figures.optional(),
});
export const updateLineInput = z
  .object({ version })
  .extend(z.object(lineFields).partial().shape);

/** The lines whose EXPECTED goes into ACTUAL. */
export const copyToActualInput = z.object({ lineIds: z.array(id).min(1).max(1000) });

export type CreateLineInput = z.infer<typeof createLineInput>;
export type UpdateLineInput = z.infer<typeof updateLineInput>;
