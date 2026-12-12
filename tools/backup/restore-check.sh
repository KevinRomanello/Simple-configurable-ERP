#!/usr/bin/env bash
# The monthly proof that a backup really comes back: it restores one (the newest, or the file given) into a
# database of its own next to the real one, compares the rows table by table, then deletes it. The real
# database is only read. docs/backup.md says how to read the result.
#   BACKUP_KEY_FILE=/root/erp-backup.key ./restore-check.sh [backups/erp-….dump.enc]
set -euo pipefail

COMPOSE=${COMPOSE:-docker compose}
DIR=${BACKUP_DIR:-./backups}
KEY=${BACKUP_KEY_FILE:?set BACKUP_KEY_FILE: the file with the passphrase of the backups}
FILE=${1:-$(ls -1t "$DIR"/erp-*.dump.enc 2>/dev/null | head -n 1)}
[ -n "$FILE" ] && [ -r "$FILE" ] || { echo "no backup to check in $DIR" >&2; exit 1; }
CHECK=erp_restore_check

psql_in() { $COMPOSE exec -T db sh -c "psql -v ON_ERROR_STOP=1 -X -At -U \"\$POSTGRES_USER\" -d $1"; }
drop() { echo "drop database if exists $CHECK;" | psql_in postgres > /dev/null; }
trap drop EXIT

drop
echo "create database $CHECK;" | psql_in postgres > /dev/null
# --no-owner/--no-privileges: the copy belongs to whoever restores it; the roles are the server's business
openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$KEY" -in "$FILE" \
  | $COMPOSE exec -T db sh -c "pg_restore --exit-on-error --no-owner --no-privileges -U \"\$POSTGRES_USER\" -d $CHECK"

# the rows of every table, in one query (query_to_xml counts a table named at run time)
COUNTS="select table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name;"
restored=$(echo "$COUNTS" | psql_in "$CHECK")
live=$(echo "$COUNTS" | psql_in '"$POSTGRES_DB"')

echo "backup: $FILE"
printf '%-32s %10s %10s\n' table backup now
join -t '|' -a 2 -e missing -o 0,1.2,2.2 <(echo "$restored" | sort) <(echo "$live" | sort) | while IFS='|' read -r t b n; do
  printf '%-32s %10s %10s%s\n' "$t" "$b" "$n" "$([ "$b" = "$n" ] || echo '   (changed since the backup)')"
done
tables=$(echo "$restored" | grep -c '|')
[ "$tables" -gt 0 ] || { echo "FAILED: the restored copy has no tables" >&2; exit 1; }
if echo "$live" | cut -d'|' -f1 | grep -qvxF -f <(echo "$restored" | cut -d'|' -f1); then
  echo "FAILED: some tables of the live database are not in the backup" >&2
  exit 1
fi
echo "ok: the backup restores, $tables tables"
