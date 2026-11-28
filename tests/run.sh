#!/bin/bash
# Runs the unit tests. With --integration, also runs the iTerm2 end-to-end test
# (opens and closes a test window; needs iTerm2 running).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "Unit tests"
osascript -l JavaScript "$ROOT/tests/unit.js" "$ROOT/bin/claude-resurrect"

echo "Shell syntax"
for f in "$ROOT/install.sh" "$ROOT/uninstall.sh" "$ROOT/tests/integration.sh" "$ROOT/tests/e2e-real-claude.sh"; do bash -n "$f"; done
echo "ok"

if [ "${1:-}" = "--integration" ]; then
  echo
  echo "Integration test (iTerm2)"
  "$ROOT/tests/integration.sh"
fi
