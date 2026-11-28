#!/bin/bash
# Installs claude-resurrect and starts its autosave agent.
#
#   curl -fsSL https://raw.githubusercontent.com/User0856/claude-resurrect-2.0/main/install.sh | bash
#
# or, from a clone of the repository:  ./install.sh
#
# Options (environment variables):
#   PREFIX=~/.local                      install to $PREFIX/bin
#   CLAUDE_RESURRECT_INTERVAL=30         seconds between autosaves
#   CLAUDE_RESURRECT_HOOK=1              also add the after-reboot reminder to your shell
set -euo pipefail

REPO="${CLAUDE_RESURRECT_REPO:-User0856/claude-resurrect-2.0}"
REF="${CLAUDE_RESURRECT_REF:-main}"
PREFIX="${PREFIX:-$HOME/.local}"
BIN_DIR="$PREFIX/bin"
TARGET="$BIN_DIR/claude-resurrect"
INTERVAL="${CLAUDE_RESURRECT_INTERVAL:-30}"

say()  { printf '%s\n' "$*"; }
die()  { printf 'claude-resurrect install: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "this tool is for macOS only."

mkdir -p "$BIN_DIR"
SRC_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

TMP="$(mktemp -t claude-resurrect)"
trap 'rm -f "$TMP"' EXIT
if [ -n "$SRC_DIR" ] && [ -f "$SRC_DIR/bin/claude-resurrect" ]; then
  cp "$SRC_DIR/bin/claude-resurrect" "$TMP"
  say "Installing from $SRC_DIR"
else
  URL="https://raw.githubusercontent.com/$REPO/$REF/bin/claude-resurrect"
  say "Downloading $URL"
  curl -fsSL "$URL" -o "$TMP" || die "download failed."
fi
head -1 "$TMP" | grep -q 'osascript -l JavaScript' || die "the downloaded file does not look like claude-resurrect."
install -m 755 "$TMP" "$TARGET"
say "Installed $TARGET ($("$TARGET" version))"

CLAUDE_RESURRECT_SELF="$TARGET" "$TARGET" install-agent --interval "$INTERVAL"

say ""
say "Saving your current tabs now:"
"$TARGET" save || say "(The first save failed; the agent will keep trying. Check: claude-resurrect status)"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say ""
     say "Note: $BIN_DIR is not on your PATH. Add this to your shell profile:"
     say "  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac

if [ "${CLAUDE_RESURRECT_HOOK:-0}" = "1" ]; then
  say ""
  "$TARGET" install-hook
fi

say ""
say "Done. After a reboot, open your terminal and run:  claude-resurrect"
say "Preview first with:                           claude-resurrect --dry-run"
[ "${CLAUDE_RESURRECT_HOOK:-0}" = "1" ] || say "Optional: have new tabs offer it after a reboot:  claude-resurrect install-hook"
