CREATE TABLE "label" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "label_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"name" text,
	"color" text,
	CONSTRAINT "label_kind_key_uq" UNIQUE("kind","key")
);
--> statement-breakpoint
CREATE TABLE "priority" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "priority_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "priority_name_uq" ON "priority" USING btree (lower("name"));--> statement-breakpoint
-- The priorities were three values in the code: red, orange and green, as in the old sheet. From here they are a list of Settings.
INSERT INTO "priority" ("name", "position") VALUES ('High', 1), ('Medium', 2), ('Low', 3);--> statement-breakpoint
INSERT INTO "label" ("kind", "key", "color")
SELECT 'priority', "id"::text, CASE "name" WHEN 'High' THEN 'red' WHEN 'Medium' THEN 'amber' ELSE 'green' END FROM "priority";--> statement-breakpoint
CREATE TRIGGER audit_label AFTER INSERT OR UPDATE OR DELETE ON "label" FOR EACH ROW EXECUTE FUNCTION audit_row();--> statement-breakpoint
CREATE TRIGGER audit_priority AFTER INSERT OR UPDATE OR DELETE ON "priority" FOR EACH ROW EXECUTE FUNCTION audit_row();
