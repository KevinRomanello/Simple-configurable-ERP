CREATE TABLE "line_item" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "line_item_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"line_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	CONSTRAINT "line_item_lineId_unique" UNIQUE("line_id")
);
--> statement-breakpoint
ALTER TABLE "category" ADD COLUMN "on_shelf" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "line_item" ADD CONSTRAINT "line_item_line_id_budget_line_id_fk" FOREIGN KEY ("line_id") REFERENCES "public"."budget_line"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
ALTER TABLE "line_item" ADD CONSTRAINT "line_item_item_id_inventory_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
CREATE INDEX "line_item_item" ON "line_item" USING btree ("item_id");--> statement-breakpoint
CREATE TRIGGER audit_line_item AFTER INSERT OR UPDATE OR DELETE ON line_item FOR EACH ROW EXECUTE FUNCTION audit_row();--> statement-breakpoint
-- the first category that never goes on a shelf (docs/inventario.md, «Le lavorazioni»): last in the list, with the fields of an item without
-- a category, like one added in Settings; where somebody made it already it only loses the tick
INSERT INTO "category" ("name", "position", "on_shelf")
  SELECT 'Lavorazioni', coalesce(max("position"), 0) + 1, false FROM "category"
  ON CONFLICT (lower("name")) DO UPDATE SET "on_shelf" = false;--> statement-breakpoint
INSERT INTO "category_field" ("category_id", "field")
  SELECT c."id", f."field" FROM "category" c, "category_field" f
  WHERE lower(c."name") = 'lavorazioni' AND f."category_id" IS NULL AND NOT EXISTS (SELECT 1 FROM "category_field" have WHERE have."category_id" = c."id");
