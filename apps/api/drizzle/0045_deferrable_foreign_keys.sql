-- Ctrl+Z (docs/accesso-e-storico.md, §8.5): undoing a save walks the history backwards, and the history writes a row deleted with
-- its children (ON DELETE CASCADE) before them: put back backwards, a child would come back before its parent. So every foreign key
-- becomes DEFERRABLE INITIALLY IMMEDIATE: for every other write nothing changes (checked at once, and the cascades act at once anyway),
-- and the undo alone defers the checks to its commit (SET CONSTRAINTS ALL DEFERRED), when the rows are as they were.
-- A foreign key added by a later migration must be made deferrable too: a test of the undo checks it.
DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND NOT condeferrable
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY IMMEDIATE', fk.tbl, fk.conname);
  END LOOP;
END $$;
