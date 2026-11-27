#!/usr/bin/env zsh
set -euo pipefail

cd /Users/geetheshwar/Documents/CODING/PYTHON/fixedit

DB_PATH="${FIXIT_DB_PATH:-data/fixedit.db}"
BACKUP_DIR="${BACKUP_DIR:-data/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/fixedit_${TIMESTAMP}.db"

if [ ! -f "$DB_PATH" ]; then
  echo "Database not found at $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".backup '$OUT_FILE'"
else
  uv run python -c "import sqlite3, sys; src = sqlite3.connect(sys.argv[1]); dst = sqlite3.connect(sys.argv[2]); src.backup(dst); dst.close(); src.close()" "$DB_PATH" "$OUT_FILE"
fi

echo "Backup written to $OUT_FILE"
