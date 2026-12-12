#!/usr/bin/env bash
# Nightly backup of the whole database (data, images and PDFs all live in it): dumped, encrypted, checked,
# kept here for BACKUP_KEEP days and copied off the server with BACKUP_COPY. docs/backup.md explains each setting.
#
# Run it from the folder of the stack (where docker compose finds the project), e.g. from cron:
#   15 3 * * *  cd /srv/erp && BACKUP_KEY_FILE=/root/erp-backup.key ./backup.sh >> backups/backup.log 2>&1
set -euo pipefail
umask 077 # the copies are readable by this user only (they are encrypted too)

COMPOSE=${COMPOSE:-docker compose}
DIR=${BACKUP_DIR:-./backups}
KEY=${BACKUP_KEY_FILE:?set BACKUP_KEY_FILE: a file with the passphrase (chmod 600), with a copy kept away from this server}
KEEP=${BACKUP_KEEP:-14}
PING=${BACKUP_PING_URL:-}

# a failure is told to the monitoring service too (it also tells when no backup arrives at all)
fail() {
  echo "$(date -u +%FT%TZ) backup FAILED: $1" >&2
  rm -f "${part:-}"
  [ -n "$PING" ] && curl -fsS -m 10 --retry 3 "$PING/fail" > /dev/null || true
  exit 1
}
trap 'fail "line $LINENO"' ERR

[ -r "$KEY" ] || fail "cannot read the key file $KEY"
mkdir -p "$DIR"
name="erp-$(date -u +%Y%m%d-%H%M%S).dump.enc"
part="$DIR/.$name.part"

# pg_dump inside the db container: the same version as the server, and no password leaves it
$COMPOSE exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass "file:$KEY" -out "$part"

# the copy must decrypt and be a whole archive, or it is not a backup
openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$KEY" -in "$part" | $COMPOSE exec -T db pg_restore --list > /dev/null \
  || fail "the new copy does not read back"
mv "$part" "$DIR/$name"

find "$DIR" -name 'erp-*.dump.enc' -mtime +"$KEEP" -delete
if [ -n "${BACKUP_COPY:-}" ]; then
  # e.g. BACKUP_COPY='rclone copy "$1" remote:erp-backups' or 'scp "$1" backup@other-host:erp/'
  sh -c "$BACKUP_COPY" _ "$DIR/$name" || fail "the copy off the server did not succeed"
else
  echo "warning: BACKUP_COPY is not set, the copy stays on this server only" >&2
fi

[ -n "$PING" ] && curl -fsS -m 10 --retry 3 "$PING" > /dev/null || true
echo "$(date -u +%FT%TZ) backup ok: $name ($(du -h "$DIR/$name" | cut -f1))"
