#!/usr/bin/env bash
# =============================================================================
# pre-deploy.sh
#
# Run this BEFORE pushing to a deployment target (Render/Vercel).
# It catches the classes of errors that have actually broken this app before:
#   1. Backend build failure (NestJS compile error or bad import)
#   2. Pending database migrations (schema drift -> "table does not exist" in prod)
#   3. Missing or wrong backend env vars (compared against backend/.env.example)
#   4. Failing backend test suite
#   5. Frontend build failures (management-portal + student-portal) — this is
#      what catches ESLint errors that Next treats as fatal in `next build`
#      even though they don't show up in a normal `yarn dev` session.
#
# Usage:
#   bash scripts/pre-deploy.sh                  # backend build + migrations + env
#   bash scripts/pre-deploy.sh --full            # + tests + both frontend builds
#   bash scripts/pre-deploy.sh --env path/to/.env   # check a specific env file
#
# Exit code 0 = safe to deploy. Non-zero = fix before deploying.
# =============================================================================

set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"

# ── Parse args ────────────────────────────────────────────────────────────────
FULL=false
ENV_FILE=""
for arg in "$@"; do
  case "$arg" in
    --full) FULL=true ;;
    --env) shift; ENV_FILE="${1:-}" ;;
    --env=*) ENV_FILE="${arg#--env=}" ;;
  esac
done

# ── Colour helpers ────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

PASS=0; FAIL=0
FAILURES=()

header()  { echo -e "\n${CYAN}${BOLD}--- $1 ---${NC}"; }
ok()      { echo -e "  ${GREEN}OK${NC}  $1"; PASS=$((PASS + 1)); }
fail()    { echo -e "  ${RED}FAIL${NC}  $1"; FAIL=$((FAIL + 1)); FAILURES+=("$1"); }
warn()    { echo -e "  ${YELLOW}WARN${NC}  $1"; }
info()    { echo -e "     $1"; }

# Cross-platform mtime (epoch seconds): tries BSD/macOS `stat -f %m` first,
# falls back to GNU/Linux `stat -c %Y`. Only trusts output that's purely
# numeric, since a `stat` invoked with the wrong dialect's flags can print a
# multi-line usage/info block instead of erroring (which silently corrupts a
# later `[[ -gt ]]` numeric comparison rather than failing loudly).
mtime_of() {
  local f="$1" t
  t="$(stat -f %m "$f" 2>/dev/null)"
  if [[ "$t" =~ ^[0-9]+$ ]]; then echo "$t"; return; fi
  t="$(stat -c %Y "$f" 2>/dev/null)"
  if [[ "$t" =~ ^[0-9]+$ ]]; then echo "$t"; return; fi
  echo 0
}

echo -e "\n${BOLD}MIVA CBT pre-deploy check${NC}"
echo -e "root : $ROOT"
echo -e "full : $FULL"
[[ -n "$ENV_FILE" ]] && echo -e "env  : $ENV_FILE"
echo ""

# ─────────────────────────────────────────────────────────────────────────────
# 1. Backend NestJS build (the FULL production build, not just tsc --noEmit —
#    catches missing modules, bad decorator usage, build plugin errors).
# ─────────────────────────────────────────────────────────────────────────────
header "1 / 6  Backend build (nest build)"

if (cd "$BACKEND" && yarn build > /tmp/miva-backend-build.log 2>&1); then
  ok "backend/dist compiled successfully"
else
  fail "backend build failed - check /tmp/miva-backend-build.log"
  tail -30 /tmp/miva-backend-build.log | sed 's/^/     /'
fi

# ─────────────────────────────────────────────────────────────────────────────
# 2. Prisma client generation / sync
#    If schema.prisma changed but `prisma generate` wasn't re-run, compiled
#    code references models/columns the generated client doesn't know about.
# ─────────────────────────────────────────────────────────────────────────────
header "2 / 6  Prisma client sync"

PRISMA="$BACKEND/node_modules/.bin/prisma"
if [[ ! -x "$PRISMA" ]]; then
  PRISMA="$ROOT/node_modules/.bin/prisma"
fi

if [[ ! -x "$PRISMA" ]]; then
  warn "prisma binary not found - skipping client sync check"
else
  SCHEMA_TS=$(mtime_of "$BACKEND/prisma/schema.prisma")
  CLIENT_TS=0
  for CLIENT_INDEX in \
    "$BACKEND/node_modules/.prisma/client/index.js" \
    "$ROOT/node_modules/.prisma/client/index.js" \
    "$ROOT/node_modules/.prisma/client/default.js"; do
    if [[ -f "$CLIENT_INDEX" ]]; then
      TS=$(mtime_of "$CLIENT_INDEX")
      [[ "$TS" -gt "$CLIENT_TS" ]] && CLIENT_TS="$TS"
    fi
  done

  if [[ "$CLIENT_TS" -eq 0 ]]; then
    warn "generated Prisma client not found - skipping timestamp check (prisma generate below still runs)"
  elif [[ "$SCHEMA_TS" -gt "$CLIENT_TS" ]]; then
    fail "Prisma client is STALE - schema.prisma was modified after prisma generate"
    info "Fix: cd backend && npx prisma generate"
  else
    ok "Prisma client is in sync with schema.prisma"
  fi

  if (cd "$BACKEND" && "$PRISMA" generate --schema=prisma/schema.prisma > /tmp/miva-prisma-generate.log 2>&1); then
    ok "prisma generate completed"
  else
    fail "prisma generate failed - check /tmp/miva-prisma-generate.log"
    tail -10 /tmp/miva-prisma-generate.log | sed 's/^/     /'
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
# 3. Pending migrations
#    This is what catches the exact bug that broke prod: migration files that
#    exist on disk (committed) but were never applied to the target database,
#    OR schema.prisma edits with no migration file at all.
# ─────────────────────────────────────────────────────────────────────────────
header "3 / 6  Database migration status"

if [[ ! -x "$PRISMA" ]]; then
  warn "prisma binary not found - skipping migration check"
  info "Run: yarn install (from repo root)"
else
  DB_URL_CMD=""
  if [[ -n "$ENV_FILE" && -f "$ENV_FILE" ]]; then
    DB_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
    [[ -n "$DB_URL" ]] && DB_URL_CMD="DATABASE_URL=$DB_URL"
  fi

  if (cd "$BACKEND" && env $DB_URL_CMD "$PRISMA" migrate status --schema=prisma/schema.prisma > /tmp/miva-migrate-status.log 2>&1); then
    if grep -qiE "not yet been applied|drift|following migration" /tmp/miva-migrate-status.log; then
      fail "Pending/unapplied migrations against the target database"
      grep -iE "not yet been applied|drift|following migration" /tmp/miva-migrate-status.log | sed 's/^/     /'
      info "Fix: run 'npx prisma migrate deploy' against that DATABASE_URL before/at deploy"
    else
      ok "All migrations applied - database schema matches migration history"
    fi
  else
    # Can't reach the DB (e.g. local Neon/Postgres not running right now) —
    # this is a WARNING not a hard failure, since the Docker CMD runs
    # `prisma migrate deploy` automatically on every boot regardless.
    warn "Could not reach the database to check migration status"
    tail -8 /tmp/miva-migrate-status.log | sed 's/^/     /'
    info "Not fatal: backend/Dockerfile's CMD runs 'prisma migrate deploy' on every container start."
    info "To check against a specific DB without deploying: DATABASE_URL=<url> npx prisma migrate status --schema=backend/prisma/schema.prisma"
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
# 4. Environment variable completeness (backend/.env.example vs target)
# ─────────────────────────────────────────────────────────────────────────────
header "4 / 6  Environment variables"

ENV_EXAMPLE="$BACKEND/.env.example"

if [[ ! -f "$ENV_EXAMPLE" ]]; then
  warn ".env.example not found at $ENV_EXAMPLE - skipping env check"
else
  EXAMPLE_KEYS=$(grep -E '^[A-Z_]+=.' "$ENV_EXAMPLE" | cut -d= -f1 | sort -u)

  if [[ -n "$ENV_FILE" && -f "$ENV_FILE" ]]; then
    FILE_KEYS=$(grep -E '^[A-Z_]+=.' "$ENV_FILE" | cut -d= -f1 | sort -u)
    MISSING=$(comm -23 <(echo "$EXAMPLE_KEYS") <(echo "$FILE_KEYS"))
    SOURCE_LABEL="$ENV_FILE"
  else
    ENV_KEYS=$(env | cut -d= -f1 | sort -u)
    MISSING=$(comm -23 <(echo "$EXAMPLE_KEYS") <(echo "$ENV_KEYS"))
    SOURCE_LABEL="current shell environment"
  fi

  DANGEROUS_DEFAULTS=(
    "change-me-to-a-long-random-string"
    "change-me-to-a-different-long-random-string"
    "ChangeMe123!"
    "DemoPass123!"
    "password"
    "secret"
    "changeme"
  )

  PLACEHOLDER_VARS=()
  if [[ -n "$ENV_FILE" && -f "$ENV_FILE" ]]; then
    while IFS= read -r line; do
      [[ "$line" =~ ^[A-Z_]+=(.+)$ ]] || continue
      key="${line%%=*}"
      val="${line#*=}"
      for danger in "${DANGEROUS_DEFAULTS[@]}"; do
        if [[ "$val" == *"$danger"* ]]; then
          PLACEHOLDER_VARS+=("$key")
          break
        fi
      done
    done < "$ENV_FILE"
  fi

  if [[ -z "$MISSING" ]]; then
    ok "All .env.example keys present in $SOURCE_LABEL"
  else
    fail "Missing env vars (in .env.example but not in $SOURCE_LABEL):"
    echo "$MISSING" | sed 's/^/     - /'
  fi

  if [[ ${#PLACEHOLDER_VARS[@]} -gt 0 ]]; then
    fail "Placeholder/default values detected - these were not replaced for a real deploy:"
    printf '     - %s\n' "${PLACEHOLDER_VARS[@]}"
  else
    [[ -n "$ENV_FILE" ]] && ok "No placeholder/default values found in $ENV_FILE"
  fi

  if [[ -n "$ENV_FILE" && -f "$ENV_FILE" ]]; then
    NODE_ENV_VAL=$(grep -E '^NODE_ENV=' "$ENV_FILE" | cut -d= -f2-)
    JWT_SECRET_VAL=$(grep -E '^JWT_SECRET=' "$ENV_FILE" | cut -d= -f2-)
    JWT_REFRESH_VAL=$(grep -E '^JWT_REFRESH_SECRET=' "$ENV_FILE" | cut -d= -f2-)
    [[ "$NODE_ENV_VAL" != "production" ]] && \
      warn "NODE_ENV=$NODE_ENV_VAL - Swagger UI exposed, verbose logging, dev behaviour active"
    [[ -n "$JWT_SECRET_VAL" && "$JWT_SECRET_VAL" == "$JWT_REFRESH_VAL" ]] && \
      fail "JWT_SECRET and JWT_REFRESH_SECRET are identical - the app refuses to boot with these equal"
    SEED_PW=$(grep -E '^SEED_SUPER_ADMIN_PASSWORD=' "$ENV_FILE" | cut -d= -f2-)
    [[ "$SEED_PW" == "ChangeMe123!" ]] && \
      fail "SEED_SUPER_ADMIN_PASSWORD is still the default ChangeMe123! - set a real value before seeding production"
  fi
fi

# ─────────────────────────────────────────────────────────────────────────────
# 5. Backend tests (optional - only in --full mode)
# ─────────────────────────────────────────────────────────────────────────────
header "5 / 6  Backend test suite"

if $FULL; then
  if (cd "$BACKEND" && yarn test --passWithNoTests --forceExit 2>&1 | tee /tmp/miva-tests.log); then
    SUMMARY=$(grep -E "Tests:|Test Suites:" /tmp/miva-tests.log | tail -2 | tr '\n' ' ')
    ok "Tests passed  -  $SUMMARY"
  else
    fail "Test suite failed - check /tmp/miva-tests.log"
    grep -E "FAIL |✕|● " /tmp/miva-tests.log | head -20 | sed 's/^/     /'
  fi
else
  warn "Skipped (run with --full to include tests)"
fi

# ─────────────────────────────────────────────────────────────────────────────
# 6. Frontend builds (optional - only in --full mode)
#    `next build` runs ESLint with build-fatal errors, catching things a
#    normal `yarn dev` session never surfaces (e.g. @typescript-eslint rules).
# ─────────────────────────────────────────────────────────────────────────────
header "6 / 6  Frontend builds"

if $FULL; then
  for app in management-portal student-portal; do
    APP_DIR="$ROOT/$app"
    if [[ -d "$APP_DIR" ]]; then
      if (cd "$APP_DIR" && yarn build > "/tmp/miva-$app-build.log" 2>&1); then
        ok "$app build passed"
      else
        fail "$app build failed - check /tmp/miva-$app-build.log"
        tail -25 "/tmp/miva-$app-build.log" | sed 's/^/     /'
      fi
    else
      warn "$app directory not found - skipped"
    fi
  done
else
  warn "Skipped (run with --full to include frontend builds)"
fi

# ─────────────────────────────────────────────────────────────────────────────
# Summary
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "-------------------------------------------------"

if [[ $FAIL -eq 0 ]]; then
  echo -e "${GREEN}${BOLD}All checks passed ($PASS passed). Safe to deploy.${NC}"
  exit 0
else
  echo -e "${RED}${BOLD}$FAIL check(s) failed. DO NOT deploy until fixed.${NC}"
  echo ""
  echo -e "${RED}Failed:${NC}"
  printf '  - %s\n' "${FAILURES[@]}"
  echo ""
  echo -e "${YELLOW}Tip: run with --full to also catch test + frontend build failures.${NC}"
  exit 1
fi
