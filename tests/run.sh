#!/bin/bash
# Runs the unit tests. With --integration, also runs the end-to-end tests for
# iTerm2, Terminal.app and tmux (they open and close test windows; need iTerm2
# running and tmux installed).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "Unit tests"
osascript -l JavaScript "$ROOT/tests/unit.js" "$ROOT/bin/claude-resurrect"

echo "Shell syntax"
for f in "$ROOT/install.sh" "$ROOT/uninstall.sh" "$ROOT/tests/integration.sh" "$ROOT/tests/integration-terminals.sh" "$ROOT/tests/integration-screen.sh" "$ROOT/tests/integration-apps.sh" "$ROOT/tests/e2e-real-claude.sh"; do bash -n "$f"; done
echo "ok"

if [ "${1:-}" = "--integration" ]; then
  echo
  echo "Integration test (iTerm2)"
  "$ROOT/tests/integration.sh"
  echo
  echo "Integration test (Terminal.app, tmux, other terminals)"
  "$ROOT/tests/integration-terminals.sh"
  echo
  echo "Integration test (GNU screen)"
  "$ROOT/tests/integration-screen.sh"
  echo
  echo "Integration test (Ghostty and other installed apps)"
  "$ROOT/tests/integration-apps.sh"
fi
