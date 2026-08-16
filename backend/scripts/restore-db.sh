#!/usr/bin/env bash
set -euo pipefail

# Restore a backup-db.sh output into the running database (spec section
# 80-83 "Backups"). Backups are pg_dump'd with --clean --if-exists, so this
# plays the dump straight over the existing DB — dump-defined schema objects are
# dropped+recreated and their data replaced — making it safe to run against the
# live database (it will not fail on rows that already exist).
#
# Usage:
#   scripts/restore-db.sh backups/miva_cbt_20260814_123456.sql.gz
#   scripts/restore-db.sh backups/miva_cbt_20260814_123456.sql.gz --yes   # skip the prompt

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <backup-file.sql.gz> [--yes]" >&2
  exit 1
fi

FILE="$1"
YES_FLAG="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ ! -f "${FILE}" ]]; then
  echo "error: no such file: ${FILE}" >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" && -f "${BACKEND_DIR}/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "${BACKEND_DIR}/.env" | head -1 | cut -d= -f2- | tr -d '"')"
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "error: DATABASE_URL is required (set it or add backend/.env)" >&2
  exit 1
fi

DB_USER="$(printf '%s' "${DATABASE_URL}" | sed -E 's#postgres(ql)?://([^:]+):[^@]*@.*#\2#')"
DB_NAME="$(printf '%s' "${DATABASE_URL}" | sed -E 's#postgres(ql)?://[^/]+/(.*)#\2#')"

if [[ "${YES_FLAG}" != "--yes" ]]; then
  read -r -p "Restore ${FILE} into database '${DB_NAME}'? This merges/overwrites data. [y/N] " CONFIRM
  if [[ "${CONFIRM}" != "y" && "${CONFIRM}" != "Y" ]]; then
    echo "aborted."
    exit 1
  fi
fi

if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^miva-cbt-postgres$'; then
  gunzip -c "${FILE}" | docker exec -i miva-cbt-postgres psql -U "${DB_USER}" -d "${DB_NAME}"
else
  gunzip -c "${FILE}" | psql "${DATABASE_URL}"
fi

echo "restore finished: ${FILE} → ${DB_NAME}"
