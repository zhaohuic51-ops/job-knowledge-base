#!/usr/bin/env bash
set -euo pipefail

BACKUP="${1:?usage: restore-db.sh <backup-file>}"
DB_PATH="${DB_PATH:-data/job-map.db}"

if [ ! -f "$BACKUP" ]; then
  echo "backup not found: $BACKUP" >&2
  exit 1
fi

cp "$BACKUP" "$DB_PATH"
echo "restored: $BACKUP -> $DB_PATH"
