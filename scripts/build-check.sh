#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# build-check.sh
#
# Builds only the apps that have staged/changed files so each commit fails
# fast locally rather than breaking a Render/Vercel deploy.
#
# Usage (called by .git/hooks/pre-commit / pre-push automatically):
#   bash scripts/build-check.sh            # auto-detect from staged files
#   bash scripts/build-check.sh all        # force-build every app
#   bash scripts/build-check.sh backend    # build one specific app
# ─────────────────────────────────────────────────────────────────────────────

set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="${1:-auto}"
FAILED=()
BUILT=()

# ── Isolated build dir ────────────────────────────────────────────────────────
# Next.js takes an exclusive lock at "<distDir>/lock" during `next build`. If
# `next dev` is already running (yarn dev:management / yarn dev:student), it
# already holds ".next/lock", so a verification build into ".next" would fail
# with "Another next build process is already running". Building into a
# separate distDir gives the check its own lock + cache, working even while
# dev servers are running, and never disturbs their `.next`. Deploys don't set
# this var, so Render/Vercel production builds still use the normal ".next".
export NEXT_BUILD_DIR=".next-check"
cleanup() {
  for app in management-portal student-portal; do
    rm -rf "$ROOT/$app/$NEXT_BUILD_DIR" 2>/dev/null || true
  done
}
trap cleanup EXIT

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

header() { echo -e "\n${CYAN}${BOLD}--- $1 ---${NC}"; }
ok()     { echo -e "${GREEN}  OK  $1${NC}"; }
fail()   { echo -e "${RED}  FAIL  $1${NC}"; }
skip()   { echo -e "${YELLOW}  --  $1 (no changes, skipped)${NC}"; }

staged_in() {
  git -C "$ROOT" diff --cached --name-only 2>/dev/null | grep -q "^$1/"
}

should_build() {
  local app="$1"
  [[ "$TARGET" == "all" || "$TARGET" == "$app" ]] && return 0
  [[ "$TARGET" == "auto" ]] && staged_in "$app" && return 0
  # Both frontends and the backend all depend on shared/ — any change there
  # can break all three, so a shared/ change forces a full check.
  [[ "$TARGET" == "auto" ]] && staged_in "shared" && return 0
  return 1
}

build() {
  local label="$1"
  local dir="$ROOT/$2"
  local cmd="$3"

  header "$label"
  echo -e "  dir : $dir"
  echo -e "  cmd : $cmd\n"

  if (cd "$dir" && eval "$cmd" 2>&1); then
    ok "$label build passed"
    BUILT+=("$label")
  else
    fail "$label build FAILED"
    FAILED+=("$label")
  fi
}

build_backend() {
  header "backend (type-check)"
  echo -e "  dir : $ROOT/backend\n"
  if (cd "$ROOT/backend" && npx tsc --noEmit 2>&1); then
    ok "backend type-check passed"
    BUILT+=("backend")
  else
    fail "backend type-check FAILED"
    FAILED+=("backend")
  fi
}

echo -e "\n${BOLD}MIVA CBT pre-commit build check${NC}"
echo -e "mode: ${CYAN}$TARGET${NC}"

ANYTHING=false

if should_build "management-portal"; then
  ANYTHING=true
  build "management-portal" "management-portal" "yarn build"
else
  skip "management-portal"
fi

if should_build "student-portal"; then
  ANYTHING=true
  build "student-portal" "student-portal" "yarn build"
else
  skip "student-portal"
fi

if [[ "$TARGET" == "all" ]] || \
   ([[ "$TARGET" == "auto" ]] && (staged_in "backend" || staged_in "shared")) || \
   [[ "$TARGET" == "backend" ]]; then
  ANYTHING=true
  build_backend
else
  skip "backend"
fi

echo ""
echo "────────────────────────────────────────────"

if ! $ANYTHING; then
  echo -e "${YELLOW}No app directories changed - nothing to build.${NC}"
  exit 0
fi

if [ ${#FAILED[@]} -eq 0 ]; then
  echo -e "${GREEN}${BOLD}All builds passed.${NC}"
  [ ${#BUILT[@]} -gt 0 ] && echo -e "  Built: ${BUILT[*]}"
  exit 0
else
  echo -e "${RED}${BOLD}Build failed for: ${FAILED[*]}${NC}"
  echo -e "${RED}  Fix the errors above before committing.${NC}"
  echo -e "${YELLOW}  To skip this check in an emergency: git commit --no-verify${NC}"
  exit 1
fi
