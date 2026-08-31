#!/usr/bin/env bash
set -euo pipefail

DB_PATH="${DB_PATH:-data/job-map.db}"
BACKUP_DIR="${BACKUP_DIR:-data/backups}"
KEEP="${KEEP:-30}"

if [ ! -f "$DB_PATH" ]; then
  echo "database not found: $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
cp "$DB_PATH" "$BACKUP_DIR/job-map-${STAMP}.db"

ls -1t "$BACKUP_DIR"/job-map-*.db 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f

echo "backup saved: $BACKUP_DIR/job-map-${STAMP}.db"
