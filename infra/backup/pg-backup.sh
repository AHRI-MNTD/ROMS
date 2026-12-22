#!/bin/sh
# ROMS PostgreSQL backup: compressed custom-format dump, verified, 14-day retention.
#
#   Usage:   infra/backup/pg-backup.sh            (run nightly from cron)
#   Restore: docker exec -i <postgres-container> pg_restore -U postgres -d roms --clean --if-exists < FILE.dump
#
# IMPORTANT: also copy BACKUP_DIR to a different machine / NAS (e.g. rsync in a second cron job).
# A backup that lives only on the same server is lost together with that server's disks.
set -eu
BACKUP_DIR="${ROMS_BACKUP_DIR:-$HOME/roms-backups}"
RETENTION_DAYS="${ROMS_BACKUP_RETENTION_DAYS:-14}"
DB_NAME="${POSTGRES_DB:-roms}"
DB_USER="${POSTGRES_USER:-postgres}"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

CONTAINER=$(docker ps -q --filter "label=com.docker.compose.project=roms" --filter "label=com.docker.compose.service=postgres" | head -n1)
if [ -z "$CONTAINER" ]; then
  echo "$(date -Is) ERROR: ROMS postgres container not running" >&2
  exit 1
fi

STAMP=$(date +%Y%m%d-%H%M%S)
TMP="$BACKUP_DIR/.roms-$STAMP.dump.partial"
OUT="$BACKUP_DIR/roms-$STAMP.dump"

docker exec "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$TMP"

# Verify the archive is readable and contains the inventory tables before keeping it
if ! docker exec -i "$CONTAINER" pg_restore --list < "$TMP" | grep -q 'TABLE DATA public InventoryMovement '; then
  echo "$(date -Is) ERROR: backup verification failed for $TMP" >&2
  rm -f "$TMP"
  exit 1
fi
mv "$TMP" "$OUT"

find "$BACKUP_DIR" -maxdepth 1 -name 'roms-*.dump' -mtime +"$RETENTION_DAYS" -delete
echo "$(date -Is) OK: $OUT ($(du -h "$OUT" | cut -f1))"
