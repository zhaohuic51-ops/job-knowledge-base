#!/bin/sh
set -e

mkdir -p /app/data/templates
cp -n /app/data-seed/templates/* /app/data/templates/ 2>/dev/null || true

exec pnpm start
