CREATE TABLE "cash_year" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cash_year_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"year" integer NOT NULL,
	CONSTRAINT "cash_year_year_unique" UNIQUE("year"),
	CONSTRAINT "cash_year_range" CHECK ("cash_year"."year" between 2000 and 2100)
);
--> statement-breakpoint
-- the years added by hand go into the history and are undone with Ctrl+Z, like every table of the register (docs/registro-di-cassa.md)
CREATE TRIGGER audit_cash_year AFTER INSERT OR UPDATE OR DELETE ON "cash_year" FOR EACH ROW EXECUTE FUNCTION audit_row();
