CREATE SEQUENCE "public"."change_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "change_id" bigint;--> statement-breakpoint
CREATE INDEX "audit_log_change" ON "audit_log" USING btree ("change_id");--> statement-breakpoint
-- Ctrl+Z (docs/accesso-e-storico.md): the history also says which save each row is of. The API takes a number from change_seq at
-- the start of a write transaction that can be undone and tells the database, like the actor:
--   select set_config('app.change_id', nextval('change_seq')::text, true);
-- Without it (a write that cannot be undone, the seed, the importer, a manual SQL session) change_id is null.
-- CREATE OR REPLACE resets what is not said again: the function keeps the owner's rights and its search_path (migration 0003).
CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor integer := nullif(current_setting('app.actor_id', true), '')::integer;
  change bigint := nullif(current_setting('app.change_id', true), '')::bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_log (actor_id, table_name, row_id, action, after, change_id)
    VALUES (actor, TG_TABLE_NAME, NEW.id, 'insert', to_jsonb(NEW), change);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO audit_log (actor_id, table_name, row_id, action, before, after, change_id)
    VALUES (actor, TG_TABLE_NAME, NEW.id, 'update', to_jsonb(OLD), to_jsonb(NEW), change);
    RETURN NEW;
  ELSE
    INSERT INTO audit_log (actor_id, table_name, row_id, action, before, change_id)
    VALUES (actor, TG_TABLE_NAME, OLD.id, 'delete', to_jsonb(OLD), change);
    RETURN OLD;
  END IF;
END;
$$ LANGUAGE plpgsql;
