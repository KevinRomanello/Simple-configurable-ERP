ALTER TABLE "reg_field" ADD COLUMN "base_key" text;--> statement-breakpoint
ALTER TABLE "reg_table" ADD COLUMN "fixed_key" text;--> statement-breakpoint
ALTER TABLE "reg_field" ADD CONSTRAINT "reg_field_base_uq" UNIQUE("table_id","base_key");--> statement-breakpoint
ALTER TABLE "reg_table" ADD CONSTRAINT "reg_table_fixedKey_unique" UNIQUE("fixed_key");