ALTER TYPE "public"."param_kind" ADD VALUE 'link';--> statement-breakpoint
ALTER TABLE "item_type" ADD COLUMN "hidden_params" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "item_type" ADD COLUMN "default_location" text;--> statement-breakpoint
ALTER TABLE "unit" ADD COLUMN "whole" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "item_type" ADD CONSTRAINT "item_type_default_location_location_code_fk" FOREIGN KEY ("default_location") REFERENCES "public"."location"("code") ON DELETE set null ON UPDATE no action DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
-- the units of pieces take no decimals (docs/inventario.md, §19); metres, kilos and litres keep them
UPDATE "unit" SET "whole" = true WHERE lower("name") IN ('pcs', 'set', 'box');