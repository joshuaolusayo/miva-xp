#!/usr/bin/env bash
set -euo pipefail

# Verify a backup actually contains a live, queryable snapshot (spec section
# 80-83 "Backups" — restore verification). Restores the dump into a scratch
# database, runs sanity queries, then drops the scratch DB. Never touches the
# real database.
#
# Usage:
#   scripts/verify-backup.sh backups/miva_cbt_20260814_123456.sql.gz

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <backup-file.sql.gz>" >&2
  exit 1
fi

FILE="$1"
if [[ ! -f "${FILE}" ]]; then
  echo "error: no such file: ${FILE}" >&2
  exit 1
fi
if ! docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^miva-cbt-postgres$'; then
  echo "error: this script needs the miva-cbt-postgres container running." >&2
  exit 1
fi

SCRATCH="miva_cbt_verify_$$"
trap 'docker exec miva-cbt-postgres dropdb -U miva_cbt --if-exists "${SCRATCH}" >/dev/null 2>&1 || true' EXIT

docker exec miva-cbt-postgres createdb -U miva_cbt "${SCRATCH}"
if ! gunzip -c "${FILE}" | docker exec -i miva-cbt-postgres psql -U miva_cbt -d "${SCRATCH}" > /dev/null 2>&1; then
  echo "RESULT: FAIL — restore into scratch DB '${SCRATCH}' errored."
  exit 1
fi

echo "Sanity counts:"
docker exec miva-cbt-postgres psql -U miva_cbt -d "${SCRATCH}" -t -c \
  "SELECT 'users', count(*) FROM users
   UNION ALL SELECT 'centres', count(*) FROM centres
   UNION ALL SELECT 'exams', count(*) FROM exams
   UNION ALL SELECT 'students', count(*) FROM students
   UNION ALL SELECT 'exam_sessions', count(*) FROM exam_sessions
   UNION ALL SELECT 'refresh_tokens', count(*) FROM refresh_tokens;"

echo
echo "RESULT: PASS — backup restored cleanly into a scratch database."
