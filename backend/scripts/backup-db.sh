#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL backup (spec section 80-83 "Backups") — pg_dump of the MIVA CBT
# database into backend/backups/ as a timestamped gzip, with retention.
#
# Dumps are emitted with --clean --if-exists so a restore can be played
# straight on top of the live database (schema objects are dropped+recreated
# and their data replaced) — no manual drop/recreate first.
#
# Works against the dockerised dev DB (miva-cbt-postgres) or any DATABASE_URL.
#
# Usage:
#   scripts/backup-db.sh                     # backup now (defaults below)
#   BACKUP_DIR=/custom/path scripts/backup-db.sh
#   BACKUP_RETENTION=30 scripts/backup-db.sh # keep last 30, default 14

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${BACKEND_DIR}/backups}"
RETENTION="${BACKUP_RETENTION:-14}"

mkdir -p "${BACKUP_DIR}"

# Load DATABASE_URL from backend/.env when not already in the environment.
if [[ -z "${DATABASE_URL:-}" && -f "${BACKEND_DIR}/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "${BACKEND_DIR}/.env" | head -1 | cut -d= -f2- | tr -d '"')"
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "error: DATABASE_URL is required (set it or add backend/.env)" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d_%H%M%S)"
OUT="${BACKUP_DIR}/miva_cbt_${STAMP}.sql.gz"

DB_USER="$(printf '%s' "${DATABASE_URL}" | sed -E 's#postgres(ql)?://([^:]+):[^@]*@.*#\2#')"
DB_NAME="$(printf '%s' "${DATABASE_URL}" | sed -E 's#postgres(ql)?://[^/]+/(.*)#\2#')"

# --clean --if-exists: drop+recreate dump-defined objects on restore, so a
# restore can be played straight on top of the live database (schema and data
# are fully replaced) — no manual drop/recreate first.
DUMP_FLAGS="--clean --if-exists"

# Prefer the dockerised postgres (dev) when its container is up; fall back to
# a local pg_dump against whatever DATABASE_URL points at.
if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^miva-cbt-postgres$'; then
  docker exec miva-cbt-postgres pg_dump ${DUMP_FLAGS} -U "${DB_USER}" -d "${DB_NAME}" | gzip > "${OUT}"
  DUMPED="docker exec miva-cbt-postgres (${DB_NAME})"
else
  pg_dump ${DUMP_FLAGS} "${DATABASE_URL}" | gzip > "${OUT}"
  DUMPED="${DATABASE_URL}"
fi

echo "backup written: ${OUT} (${DUMPED})"

# Retention — prune the oldest beyond RETENTION.
COUNT="$((RETENTION + 1))"
if [[ "$(ls -1 "${BACKUP_DIR}"/miva_cbt_*.sql.gz 2>/dev/null | wc -l | tr -d ' ')" -gt "${RETENTION}" ]]; then
  ls -1t "${BACKUP_DIR}"/miva_cbt_*.sql.gz | tail -n "+${COUNT}" | xargs -r rm -f
  echo "retention: pruned to the newest ${RETENTION} backup(s)."
fi
