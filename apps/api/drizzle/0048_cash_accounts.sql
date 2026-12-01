-- The accounts of the register become a list of Settings (docs/registro-di-cassa.md, §4.1): the enum and the table share the name
-- cash_account, so the columns leave the enum first, the enum goes, then the table comes. Written by hand for that order.
ALTER TABLE "cash_entry" ALTER COLUMN "account" SET DATA TYPE text USING "account"::text;--> statement-breakpoint
ALTER TABLE "cash_opening" ALTER COLUMN "account" SET DATA TYPE text USING "account"::text;--> statement-breakpoint
DROP TYPE "public"."cash_account";--> statement-breakpoint
CREATE TABLE "cash_account" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cash_account_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"key" text NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"in_total" boolean DEFAULT true NOT NULL,
	"closed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "cash_account_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "cash_account_name_uq" ON "cash_account" USING btree (lower("name"));--> statement-breakpoint
-- the three accounts there were, with the name an admin may have given them in Settings › States (it was kept in label); Paypal stays out of the total
INSERT INTO "cash_account" ("key", "name", "position", "in_total")
SELECT a.key, coalesce(nullif(trim(l.name), ''), a.name), a.position, a.in_total
FROM (VALUES ('cash', 'CASSA', 1, true), ('bank', 'BANCA', 2, true), ('paypal', 'PAYPAL', 3, false)) AS a(key, name, position, in_total)
LEFT JOIN "label" l ON l.kind = 'account' AND l.key = a.key
ORDER BY a.position;--> statement-breakpoint
-- their colours: the label of an account is now kept by its id, like the entries of every list; one that had none keeps the one it showed
INSERT INTO "label" ("kind", "key", "color")
SELECT 'account', c.id::text, coalesce(l.color, d.color)
FROM "cash_account" c
JOIN (VALUES ('cash', 'green'), ('bank', 'blue'), ('paypal', 'violet')) AS d(key, color) ON d.key = c.key
LEFT JOIN "label" l ON l.kind = 'account' AND l.key = c.key;--> statement-breakpoint
DELETE FROM "label" WHERE "kind" = 'account' AND "key" IN ('cash', 'bank', 'paypal');--> statement-breakpoint
-- deferrable like every foreign key, so that Ctrl+Z can put rows back in any order (0045)
ALTER TABLE "cash_entry" ADD CONSTRAINT "cash_entry_account_cash_account_key_fk" FOREIGN KEY ("account") REFERENCES "public"."cash_account"("key") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
ALTER TABLE "cash_opening" ADD CONSTRAINT "cash_opening_account_cash_account_key_fk" FOREIGN KEY ("account") REFERENCES "public"."cash_account"("key") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint
-- the accounts go into the history and are undone with Ctrl+Z, like every list of the register; after the rows, which are not a change of anybody
CREATE TRIGGER audit_cash_account AFTER INSERT OR UPDATE OR DELETE ON "cash_account" FOR EACH ROW EXECUTE FUNCTION audit_row();
