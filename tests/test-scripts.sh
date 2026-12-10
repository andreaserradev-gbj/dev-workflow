#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")/../plugins/dev-workflow/skills/dev-checkpoint/scripts" && pwd)"
PASS=0
FAIL=0

run_test() {
  local name="$1" expected_exit="$2" expected_output="$3"
  shift 3
  local actual_output actual_exit
  actual_output=$("$@" 2>&1) && actual_exit=0 || actual_exit=$?

  if [ "$actual_exit" -ne "$expected_exit" ]; then
    echo "FAIL: $name (exit: expected $expected_exit, got $actual_exit)"
    echo "      output: $actual_output"
    FAIL=$((FAIL + 1))
    return
  fi

  if [ -n "$expected_output" ] && [ "$actual_output" != "$expected_output" ]; then
    echo "FAIL: $name (output: expected '$expected_output', got '$actual_output')"
    FAIL=$((FAIL + 1))
    return
  fi

  echo "PASS: $name"
  PASS=$((PASS + 1))
}

run_test_empty() {
  local name="$1" expected_exit="$2"
  shift 2
  local actual_output actual_exit
  actual_output=$("$@" 2>&1) && actual_exit=0 || actual_exit=$?

  if [ "$actual_exit" -ne "$expected_exit" ]; then
    echo "FAIL: $name (exit: expected $expected_exit, got $actual_exit)"
    echo "      output: $actual_output"
    FAIL=$((FAIL + 1))
    return
  fi

  if [ -n "$actual_output" ]; then
    echo "FAIL: $name (expected empty output, got '$actual_output')"
    FAIL=$((FAIL + 1))
    return
  fi

  echo "PASS: $name"
  PASS=$((PASS + 1))
}

PROJECT_ROOT="$(git rev-parse --show-toplevel)"
CURRENT_BRANCH="$(git branch --show-current)"

echo "--- discover.sh ---"

run_test "root returns git toplevel" \
  0 "$PROJECT_ROOT" \
  bash "$SCRIPT_DIR/discover.sh" root

run_test "checkpoints with no .dev/ exits 1" \
  1 "No .dev/ directory" \
  bash "$SCRIPT_DIR/discover.sh" checkpoints /tmp

run_test "features with no .dev/ exits 1" \
  1 "No .dev/ directory" \
  bash "$SCRIPT_DIR/discover.sh" features /tmp

run_test_empty "features with non-matching filter returns empty" \
  0 \
  bash "$SCRIPT_DIR/discover.sh" features "$PROJECT_ROOT" "nonexistent-xyz-999"

run_test "archived with no .dev-archive/ returns empty exit 0" \
  0 "" \
  bash "$SCRIPT_DIR/discover.sh" archived /tmp

run_test "invalid mode exits 1" \
  1 "Usage: discover.sh {root|checkpoints|features|archived|status-reports} ..." \
  bash "$SCRIPT_DIR/discover.sh" bogus

# Regression: an empty root arg (e.g. an unsubstituted $PROJECT_ROOT from a
# harness that doesn't expand the pseudo-variable) must fall back to the
# git toplevel / cwd instead of aborting with "root required".
TMPDIR_FALLBACK="$(mktemp -d)"
mkdir -p "$TMPDIR_FALLBACK/.dev/test-feat"
: > "$TMPDIR_FALLBACK/.dev/test-feat/checkpoint.md"
run_test "checkpoints with empty root falls back to cwd" \
  0 "$TMPDIR_FALLBACK/.dev/test-feat/checkpoint.md" \
  bash -c "cd '$TMPDIR_FALLBACK' && bash '$SCRIPT_DIR/discover.sh' checkpoints ''"
rm -rf "$TMPDIR_FALLBACK"

echo ""
echo "--- git-state.sh ---"

run_test "brief outputs branch line" \
  0 "" \
  bash "$SCRIPT_DIR/git-state.sh" brief
# Can't match exact output (branch varies), just check exit 0

run_test "full outputs branch line" \
  0 "" \
  bash "$SCRIPT_DIR/git-state.sh" full

# Test outside git repo
TMPDIR_NOGIT="$(mktemp -d)"
run_test "brief outside git repo outputs git:false" \
  0 "git:false" \
  env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_PREFIX -u GIT_COMMON_DIR \
    bash -c "cd '$TMPDIR_NOGIT' && bash '$SCRIPT_DIR/git-state.sh' brief"

run_test "full outside git repo outputs git:false" \
  0 "git:false" \
  env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_PREFIX -u GIT_COMMON_DIR \
    bash -c "cd '$TMPDIR_NOGIT' && bash '$SCRIPT_DIR/git-state.sh' full"
rmdir "$TMPDIR_NOGIT"

run_test "invalid mode exits 1" \
  1 "Usage: git-state.sh {brief|full}" \
  bash "$SCRIPT_DIR/git-state.sh" bogus

echo ""
echo "--- worktree-setup.sh ---"

run_test "check on non-default branch returns skip" \
  0 "skip:not-default-branch" \
  bash "$SCRIPT_DIR/worktree-setup.sh" check test-feature "$PROJECT_ROOT" "feature/some-branch"

run_test "check on main branch returns offer" \
  0 "offer" \
  bash "$SCRIPT_DIR/worktree-setup.sh" check "nonexistent-worktree-test" "$PROJECT_ROOT" "main"

if [ "$CURRENT_BRANCH" = "main" ] || [ "$CURRENT_BRANCH" = "master" ]; then
  EMPTY_BRANCH_EXPECTED="offer"
else
  EMPTY_BRANCH_EXPECTED="skip:not-default-branch"
fi
run_test "check with empty branch falls back to current" \
  0 "$EMPTY_BRANCH_EXPECTED" \
  bash "$SCRIPT_DIR/worktree-setup.sh" check "nonexistent-worktree-test" "$PROJECT_ROOT" ""

TMPDIR_NOGIT2="$(mktemp -d)"
run_test "check outside git repo returns skip" \
  0 "skip:not-a-git-repo" \
  env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE -u GIT_PREFIX -u GIT_COMMON_DIR \
    bash -c "cd '$TMPDIR_NOGIT2' && bash '$SCRIPT_DIR/worktree-setup.sh' check test-feature '$TMPDIR_NOGIT2' main"
rmdir "$TMPDIR_NOGIT2"

run_test "invalid mode exits 1" \
  1 "Usage: worktree-setup.sh {check|branch|execute} ..." \
  bash "$SCRIPT_DIR/worktree-setup.sh" bogus

echo ""
echo "--- validate.sh ---"

run_test "normalize UPPER-CASE!" \
  0 "upper-case" \
  bash "$SCRIPT_DIR/validate.sh" normalize "UPPER-CASE!"

run_test "normalize spaces and symbols" \
  0 "my-cool-feature" \
  bash "$SCRIPT_DIR/validate.sh" normalize "My Cool Feature!!!"

run_test "path traversal rejected" \
  1 "Invalid checkpoint path (traversal)" \
  bash "$SCRIPT_DIR/validate.sh" checkpoint-path "../etc/passwd" "$PROJECT_ROOT"

run_test "checkpoint path outside .dev/ rejected" \
  1 "Invalid checkpoint path" \
  bash "$SCRIPT_DIR/validate.sh" checkpoint-path "$PROJECT_ROOT/other/checkpoint.md" "$PROJECT_ROOT"

run_test "feature path outside .dev/ rejected" \
  1 "Invalid feature path" \
  bash "$SCRIPT_DIR/validate.sh" feature-path "$PROJECT_ROOT/other/feature" "$PROJECT_ROOT"

run_test "valid slug passes" \
  0 "my-feature" \
  bash "$SCRIPT_DIR/validate.sh" slug "my-feature"

run_test "invalid slug rejected" \
  1 "Invalid feature name slug: UPPER" \
  bash "$SCRIPT_DIR/validate.sh" slug "UPPER"

run_test "invalid mode exits 1" \
  1 "Usage: validate.sh {checkpoint-path|feature-path|normalize|slug} ..." \
  bash "$SCRIPT_DIR/validate.sh" bogus

echo ""
echo "--- script sync ---"

SKILLS_DIR="$(cd "$(dirname "$0")/../plugins/dev-workflow/skills" && pwd)"

check_sync() {
  local script="$1"
  shift
  local canonical="$SKILLS_DIR/dev-checkpoint/scripts/$script"
  local canonical_hash
  canonical_hash="$(cksum "$canonical" | cut -d' ' -f1)"
  for skill in "$@"; do
    local copy="$SKILLS_DIR/$skill/scripts/$script"
    local copy_hash
    copy_hash="$(cksum "$copy" | cut -d' ' -f1)"
    if [ "$canonical_hash" != "$copy_hash" ]; then
      echo "FAIL: $script in $skill differs from dev-checkpoint (canonical)"
      FAIL=$((FAIL + 1))
    else
      echo "PASS: $script in sync ($skill)"
      PASS=$((PASS + 1))
    fi
  done
}

check_sync discover.sh dev-orchestrator dev-plan dev-resume dev-wrapup dev-review dev-wiki
check_sync validate.sh dev-orchestrator dev-plan dev-resume dev-review dev-wiki
check_sync git-state.sh dev-resume dev-review

BIN_DIR="$(cd "$(dirname "$0")/../plugins/dev-workflow/bin" && pwd)"

check_bin_sync() {
  local file="$1"
  shift
  local canonical="$BIN_DIR/$file"
  local canonical_hash
  canonical_hash="$(cksum "$canonical" | cut -d' ' -f1)"
  for skill in "$@"; do
    local copy="$SKILLS_DIR/$skill/scripts/$file"
    local copy_hash
    copy_hash="$(cksum "$copy" | cut -d' ' -f1)"
    if [ "$canonical_hash" != "$copy_hash" ]; then
      echo "FAIL: $file in $skill differs from bin/ (canonical)"
      FAIL=$((FAIL + 1))
    else
      echo "PASS: $file in sync ($skill)"
      PASS=$((PASS + 1))
    fi
  done
}

check_bin_sync dev-workflow.cjs dev-checkpoint dev-orchestrator dev-plan dev-resume dev-review dev-wiki

echo ""
echo "--- CLI bundle hygiene ---"
# Ensure server-only runtime (chokidar) and server bind flags/env ('0.0.0.0',
# DEV_DASHBOARD_HOST) never leak into the unminified CLI bundle scanned by skills.sh.
CLI_BUNDLE="$BIN_DIR/dev-workflow.cjs"
for forbidden in chokidar 0.0.0.0 DEV_DASHBOARD_HOST; do
  if grep -Fq "$forbidden" "$CLI_BUNDLE"; then
    echo "FAIL: dev-workflow.cjs contains forbidden token '$forbidden'"
    FAIL=$((FAIL + 1))
  else
    echo "PASS: dev-workflow.cjs free of '$forbidden'"
    PASS=$((PASS + 1))
  fi
done

# no-herdr guard: the orchestrator skill runs in-session; no worker/pane protocol
# may reappear in the skill's hand-written files. Derived bundle copies are
# regenerated from tools/dev-workflow-cli/src, so the guard targets SKILL.md and
# scripts/*.sh only — a herdr word shipped in a future generated bundle must not
# fire on incidental content.
echo ""
echo "--- no-herdr guard ---"
ORCH_DIR="$SKILLS_DIR/dev-orchestrator"
GUARD_HITS="$(grep -ril herdr "$ORCH_DIR/SKILL.md" "$ORCH_DIR"/scripts/*.sh 2>/dev/null || true)"
if [ ! -f "$ORCH_DIR/SKILL.md" ]; then
  echo "FAIL: dev-orchestrator SKILL.md missing — guard has no subject"
  FAIL=$((FAIL + 1))
elif [ -n "$GUARD_HITS" ]; then
  echo "FAIL: dev-orchestrator skill contains herdr references:"
  grep -rin herdr "$ORCH_DIR/SKILL.md" "$ORCH_DIR"/scripts/*.sh | head -10
  FAIL=$((FAIL + 1))
else
  echo "PASS: dev-orchestrator skill herdr-free"
  PASS=$((PASS + 1))
fi

echo ""
echo "--- bundle smoke test ---"
# Runs the ACTUAL shipped .cjs end-to-end (not just byte-identity). The vitest suites
# import TS source and never load the bundle, so this is the only automated layer that
# catches a bundle-level regression — e.g. if the esbuild dynamic-code stub (the eval /
# new Function strip in scripts/bundle.js) ever broke gray-matter's YAML frontmatter
# parse or js-yaml's date coercion. Exercises the real parse path via resume-context.
SMOKE_DIR="$(mktemp -d)"
SMOKE_FEATURE="$SMOKE_DIR/.dev/smoke-feature"
mkdir -p "$SMOKE_FEATURE"
cat > "$SMOKE_FEATURE/00-master-plan.md" <<'SMOKE_EOF'
# Smoke Feature
**Status**: In Progress
## Phase 1: Smoke
1. ⬜ step
SMOKE_EOF
cat > "$SMOKE_FEATURE/checkpoint.md" <<'SMOKE_EOF'
---
branch: smoke/test-branch
last_commit: abc1234
uncommitted_changes: false
checkpointed: 2026-06-21T10:00:00.000Z
---

<context>Smoke parse check</context>
<next_action>Verify the bundled .cjs parses YAML frontmatter</next_action>
SMOKE_EOF
SMOKE_OUT="$(node "$BIN_DIR/dev-workflow.cjs" resume-context --json --dir "$SMOKE_FEATURE" 2>&1)" && SMOKE_EXIT=0 || SMOKE_EXIT=$?
if [ "$SMOKE_EXIT" -eq 0 ] && printf '%s' "$SMOKE_OUT" | grep -q 'smoke/test-branch'; then
  echo "PASS: bundled dev-workflow.cjs parses YAML frontmatter (resume-context)"
  PASS=$((PASS + 1))
else
  echo "FAIL: bundled dev-workflow.cjs smoke (exit $SMOKE_EXIT)"
  echo "      output: $SMOKE_OUT"
  FAIL=$((FAIL + 1))
fi
rm -rf "$SMOKE_DIR"

echo ""
echo "--- TUI bundle smoke test ---"
# The TUI is a foreground Ink app — it can't be run to completion headlessly (it
# blocks on a TTY waiting for `q`). `node --check` validates that the shipped ESM
# artifact PARSES (ESM + top-level await + the createRequire banner), catching a
# bundle-level regression (e.g. a broken esbuild strip/stub plugin) without a TTY.
# The TUI is NOT part of check_sync/check_bin_sync: its cli.mjs is an ESM entry,
# not a dev-workflow.cjs copy, and its launcher (launch.sh) is skill-specific.
TUI_BUNDLE="$PROJECT_ROOT/plugins/dev-workflow/skills/dev-dashboard-tui/tui/cli.mjs"
if [ ! -f "$TUI_BUNDLE" ]; then
  echo "FAIL: TUI bundle missing at $TUI_BUNDLE (run: cd tools/dev-dashboard-tui && npm run bundle)"
  FAIL=$((FAIL + 1))
elif node --check "$TUI_BUNDLE" 2>/tmp/tui-bundle-check.log; then
  echo "PASS: shipped TUI cli.mjs parses (node --check)"
  PASS=$((PASS + 1))
else
  echo "FAIL: shipped TUI cli.mjs failed node --check"
  cat /tmp/tui-bundle-check.log
  FAIL=$((FAIL + 1))
fi

echo ""
echo "--- version badge sync ---"

MARKET_VERSION="$(grep -m1 '"version"' "$PROJECT_ROOT/.claude-plugin/marketplace.json" 2>/dev/null | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/' || true)"
README_VERSION="$(grep -m1 'img.shields.io/badge/version-' "$PROJECT_ROOT/README.md" 2>/dev/null | sed -E 's#.*badge/version-([^-]+)-green.*#\1#' || true)"

if [ -z "$MARKET_VERSION" ]; then
  echo "FAIL: could not read version from .claude-plugin/marketplace.json"
  FAIL=$((FAIL + 1))
elif [ -z "$README_VERSION" ]; then
  echo "FAIL: could not read version badge from README.md"
  FAIL=$((FAIL + 1))
elif [ "$MARKET_VERSION" != "$README_VERSION" ]; then
  echo "FAIL: README badge ($README_VERSION) does not match marketplace.json ($MARKET_VERSION) -- bump the badge"
  FAIL=$((FAIL + 1))
else
  echo "PASS: README version badge matches marketplace.json ($MARKET_VERSION)"
  PASS=$((PASS + 1))
fi

echo ""
echo "--- dev-dashboard stop.sh regression tests ---"
STOP_TESTS="$(cd "$(dirname "$0")" && pwd)/test-dev-dashboard-stop.sh"
if bash "$STOP_TESTS" >/tmp/dev-dashboard-stop.log 2>&1; then
  echo "PASS: tests/test-dev-dashboard-stop.sh"
  PASS=$((PASS + 1))
else
  echo "FAIL: tests/test-dev-dashboard-stop.sh (see /tmp/dev-dashboard-stop.log)"
  cat /tmp/dev-dashboard-stop.log
  FAIL=$((FAIL + 1))
fi

echo ""
echo "--- dev-dashboard read-port.cjs unit tests ---"
READ_PORT_TESTS="$(cd "$(dirname "$0")" && pwd)/test-dev-dashboard-read-port.sh"
if bash "$READ_PORT_TESTS" >/tmp/dev-dashboard-read-port.log 2>&1; then
  echo "PASS: tests/test-dev-dashboard-read-port.sh"
  PASS=$((PASS + 1))
else
  echo "FAIL: tests/test-dev-dashboard-read-port.sh (see /tmp/dev-dashboard-read-port.log)"
  cat /tmp/dev-dashboard-read-port.log
  FAIL=$((FAIL + 1))
fi

echo ""
echo "=== Results: $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ] || exit 1
