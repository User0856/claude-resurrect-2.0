#!/bin/bash
# Removes claude-resurrect and its autosave agent.
#   curl -fsSL https://raw.githubusercontent.com/User0856/claude-resurrect-2.0/main/uninstall.sh | bash
#   ./uninstall.sh            keep saved snapshots
#   ./uninstall.sh --purge    also delete saved snapshots
set -euo pipefail

PREFIX="${PREFIX:-$HOME/.local}"
TARGET="$PREFIX/bin/claude-resurrect"
LABEL="io.github.claude-resurrect.autosave"
STATE="${CLAUDE_RESURRECT_STATE_DIR:-$HOME/.local/state/claude-resurrect}"

[ -x "$TARGET" ] && "$TARGET" uninstall-hook >/dev/null 2>&1 || true
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -f "$TARGET"
echo "Removed the autosave agent, the shell reminder (if any) and $TARGET."

if [ "${1:-}" = "--purge" ]; then
  rm -rf "$STATE"
  echo "Deleted saved snapshots in $STATE."
else
  echo "Saved snapshots are still in $STATE (use --purge to delete them)."
fi
