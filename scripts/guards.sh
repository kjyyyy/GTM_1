#!/usr/bin/env bash
# Global invariant guards (BUILD.md Section 6). Run in CI and locally via `pnpm guard`.
set -euo pipefail

fail=0

# Only scan first-party source; never node_modules / build output.
SRC_GLOBS=(--include="*.ts" --include="*.tsx")
EXCLUDES=(--exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.next --exclude-dir=coverage)
SRC_DIRS=(packages app lib)

echo "guard: no headless browser engines imported in runtime code"
# Match actual imports/requires of a browser engine, not mere mentions in comments/tests.
if grep -RInE "${EXCLUDES[@]}" "(import|require|from).*(playwright|puppeteer|chromium)" \
  "${SRC_GLOBS[@]}" \
  "${SRC_DIRS[@]}" 2>/dev/null; then
  echo "  FAIL: found a headless-browser import (HTTP-only is required)"
  fail=1
else
  echo "  ok"
fi

echo "guard: no hardcoded secrets"
if grep -RInE "${EXCLUDES[@]}" "(sk-[A-Za-z0-9]{16,}|api[_-]?key[[:space:]]*=[[:space:]]*[\"'][A-Za-z0-9]{12,})" \
  "${SRC_GLOBS[@]}" \
  "${SRC_DIRS[@]}" 2>/dev/null; then
  echo "  FAIL: looks like a hardcoded secret"
  fail=1
else
  echo "  ok"
fi

if [ "$fail" -ne 0 ]; then
  echo "guards FAILED"
  exit 1
fi
echo "all guards passed"
