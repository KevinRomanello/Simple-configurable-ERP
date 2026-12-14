#!/usr/bin/env bash
# The whole way back, as on the day the database is lost (docs/backup.md, §5), on a database that may be thrown away: a backup,
# the monthly check, then the database DROPPED and restored from the copy, the API's user given its rights again (SETUP), every
# table compared with what it had before, and a read as the API's user. Used by the CI (job "Backup and restore").
# Never on a server with real data: it asks ALLOW_DROP=yes.
#   ALLOW_DROP=yes BACKUP_KEY_FILE=key SETUP="pnpm db:migrate && pnpm db:roles" ./tools/backup/full-check.sh
set -euo pipefail

: "${ALLOW_DROP:?this script drops the database: set ALLOW_DROP=yes, only on a database that may be thrown away}"
[ "$ALLOW_DROP" = "yes" ] || { echo "ALLOW_DROP must be yes" >&2; exit 1; }
COMPOSE=${COMPOSE:-docker compose}
DIR=${BACKUP_DIR:-./backups}
KEY=${BACKUP_KEY_FILE:?set BACKUP_KEY_FILE: the file with the passphrase of the backups}
SETUP=${SETUP:?set SETUP: the command that gives the API user its rights again, e.g. "pnpm db:migrate && pnpm db:roles"}
APP_USER=${APP_USER:-erp_app}
HERE=$(dirname "$0")

psql_db() { $COMPOSE exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; }
COUNTS="select table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name;"

"$HERE/backup.sh"
"$HERE/restore-check.sh"
before=$(echo "$COUNTS" | psql_db)
file=$(ls -1t "$DIR"/erp-*.dump.enc | head -n 1)

echo "dropping the database and restoring $file"
$COMPOSE exec -T db sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$KEY" -in "$file" \
  | $COMPOSE exec -T db sh -c 'pg_restore --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
sh -c "$SETUP"

after=$(echo "$COUNTS" | psql_db)
if ! diff <(echo "$before") <(echo "$after"); then
  echo "FAILED: the restored database is not the one backed up (above: < before, > after)" >&2
  exit 1
fi
# the restore leaves out the rights (--no-privileges): the API's user must be able to read again after SETUP
$COMPOSE exec -T db sh -c "psql -v ON_ERROR_STOP=1 -X -At -U $APP_USER -d \"\$POSTGRES_DB\" -c 'select count(*) from app_user'" > /dev/null \
  || { echo "FAILED: the API's user ($APP_USER) cannot read after the restore" >&2; exit 1; }
echo "ok: dropped, restored and set up again: $(echo "$after" | grep -c '|') tables with the same rows, readable by $APP_USER"
