-- The partial sponsor of the old sheet was a discount nobody pays (docs/sponsor-e-fondi.md, §7): a line still carrying one gets the
-- price that was left of it, so its outflow does not change, before the value goes.
UPDATE "line_figures" SET "unit_net_cost" = round(greatest("quantity" * "unit_net_cost" - "sponsor_value", 0) / "quantity", 4)
  WHERE "sponsor_type" = 'partial' AND "sponsor_value" IS NOT NULL AND "quantity" > 0;--> statement-breakpoint
UPDATE "line_figures" SET "sponsor_type" = 'none' WHERE "sponsor_type" = 'partial';--> statement-breakpoint
ALTER TABLE "line_figures" ALTER COLUMN "sponsor_type" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."sponsor_type";--> statement-breakpoint
CREATE TYPE "public"."sponsor_type" AS ENUM('none', 'total');--> statement-breakpoint
ALTER TABLE "line_figures" ALTER COLUMN "sponsor_type" SET DATA TYPE "public"."sponsor_type" USING "sponsor_type"::"public"."sponsor_type";--> statement-breakpoint
ALTER TABLE "line_figures" DROP COLUMN "sponsor_value";