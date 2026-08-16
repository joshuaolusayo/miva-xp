#!/usr/bin/env bash
set -uo pipefail

# Local smoke test for the MIVA CBT dev environment (spec section "local dev").
# Checks the pieces needed to run and manually test the platform: the dockerised
# infra (postgres/redis/mailhog), required backend env, the backend API, the
# frontends, and Redis/MailHog plumbing. Fails fast on the first broken piece.
#
# Usage:
#   scripts/local-smoke.sh                    # defaults (dev ports/URLs)
#   MANAGEMENT_PORTAL_URL=... scripts/local-smoke.sh

BACKEND_URL="${BACKEND_URL:-http://localhost:4001}"
MANAGEMENT_PORTAL_URL="${MANAGEMENT_PORTAL_URL:-http://localhost:4000}"
STUDENT_PORTAL_URL="${STUDENT_PORTAL_URL:-http://localhost:4002}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/../backend" && pwd)"

FAILURES=0

say()  { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
pass() { printf '  \033[32mPASS\033[0m  %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAILURES=$((FAILURES + 1)); }

say "Infrastructure containers"
for CONTAINER in miva-cbt-postgres miva-cbt-redis miva-cbt-mailhog; do
  STATE="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${CONTAINER}" 2>/dev/null)"
  if [[ "${STATE}" == "healthy" || "${STATE}" == "running" ]]; then
    pass "${CONTAINER} (${STATE})"
  else
    fail "${CONTAINER} not healthy (state: ${STATE:-missing})"
  fi
done

say "Redis reachable + throttler storage alive"
REDIS_PING="$(docker exec miva-cbt-redis redis-cli ping 2>/dev/null)"
if [[ "${REDIS_PING}" == "PONG" ]]; then
  pass "redis ping PONG"
else
  fail "redis ping failed: ${REDIS_PING:-no response}"
fi

say "MailHog SMTP capture"
MAILHOG_CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://localhost:8025/api/v1/messages)"
if [[ "${MAILHOG_CODE}" == "200" ]]; then
  pass "MailHog API reachable (${MAILHOG_CODE})"
else
  fail "MailHog API unreachable (${MAILHOG_CODE:-timeout})"
fi

say "Backend .env required variables"
REQUIRED=(DATABASE_URL JWT_SECRET JWT_REFRESH_SECRET MANAGEMENT_PORTAL_URL STUDENT_PORTAL_URL)
for VAR in "${REQUIRED[@]}"; do
  if [[ -f "${BACKEND_DIR}/.env" ]] && grep -qE "^${VAR}=" "${BACKEND_DIR}/.env"; then
    pass "${VAR} set"
  else
    fail "${VAR} missing from backend/.env"
  fi
done

say "Backend API"
for ENDPOINT in /api/v1/health/liveness /api/v1/health/readiness; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "${BACKEND_URL}${ENDPOINT}")"
  if [[ "${CODE}" == "200" ]]; then
    pass "${ENDPOINT} -> 200"
  else
    fail "${ENDPOINT} -> ${CODE:-timeout}"
  fi
done

say "Frontends"
for NAME_URL in "Management Portal:${MANAGEMENT_PORTAL_URL}" "Student Portal:${STUDENT_PORTAL_URL}"; do
  NAME="${NAME_URL%%:*}"
  URL="${NAME_URL#*:}"
  CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "${URL}")"
  if [[ "${CODE}" == "200" || "${CODE}" == "307" || "${CODE}" == "308" ]]; then
    pass "${NAME} reachable (${CODE})"
  else
    fail "${NAME} unreachable (${CODE:-timeout})"
  fi
done

say "Result"
if [[ "${FAILURES}" -eq 0 ]]; then
  printf '  \033[32mALL CHECKS PASSED\033[0m\n'
  exit 0
fi
printf '  \033[31m%d CHECK(S) FAILED\033[0m\n' "${FAILURES}"
exit 1
