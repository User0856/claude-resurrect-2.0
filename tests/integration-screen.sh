#!/bin/bash
# End-to-end test for GNU screen with tests/fixtures/fake-claude and a
# throwaway config/state folder. Starts a detached screen session with two
# windows, saves, kills everything, restores, and checks the session came back.
# Your real sessions and snapshots are not touched.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/claude-resurrect"
T="$(mktemp -d -t claude-resurrect-it)"
# The compiled stand-in: screen's STY must be readable from its environment.
FAKE="$T/fake-claude-bin"
cc -o "$FAKE" "$ROOT/tests/fixtures/fake-claude.c" || { echo "a C compiler (Xcode Command Line Tools) is needed for this test"; exit 1; }
export CLAUDE_CONFIG_DIR="$T/claude"
export CLAUDE_RESURRECT_STATE_DIR="$T/state"
export CLAUDE_RESURRECT_CLAUDE_CMD="CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR $FAKE"
export CLAUDE_RESURRECT_DELAY=0.2
export SHELL=/bin/sh   # quick, predictable shell for the restored windows
mkdir -p "$T/work/a dir" "$T/work/b" "$CLAUDE_CONFIG_DIR/sessions"
DIRA="$(cd "$T/work/a dir" && pwd -P)"
DIRB="$(cd "$T/work/b" && pwd -P)"
SCREEN_BIN="${CLAUDE_RESURRECT_SCREEN:-$(command -v screen || true)}"
[ -x "$SCREEN_BIN" ] || { echo "screen is needed for this test"; exit 1; }
NAME="crtest$$"

PASS=0
FAIL=0
ok()   { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }
wait_for() { local deadline=$((SECONDS + $1)); while ! eval "$2"; do [ $SECONDS -ge $deadline ] && return 1; sleep 0.2; done; }
live_fakes() {
  local f pid
  for f in "$CLAUDE_CONFIG_DIR"/sessions/*.json; do
    [ -e "$f" ] || continue
    pid="$(basename "$f" .json)"
    kill -0 "$pid" 2>/dev/null && echo "$pid"
  done
  return 0
}
count_live() { live_fakes | wc -l | tr -d ' '; }
kill_fakes() { local p; for p in $(live_fakes); do kill "$p"; done; wait_for 10 '[ "$(count_live)" = 0 ]'; }
screen_ls() { "$SCREEN_BIN" -ls 2>/dev/null || true; }   # exits non-zero even when it lists sessions
quit_screen() { "$SCREEN_BIN" -S "$NAME" -X quit >/dev/null 2>&1 || true; }
cleanup() { kill_fakes >/dev/null 2>&1 || true; quit_screen; rm -rf "$T"; }
trap cleanup EXIT

q() { printf "'%s'" "${1//\'/\'\\\'\'}"; }
run_in() { echo "cd $(q "$1") && $CLAUDE_RESURRECT_CLAUDE_CMD --session-id $2; exec /bin/sh"; }

echo "1. a screen session with two windows"
"$SCREEN_BIN" -dmS "$NAME" -t one /bin/sh -c "$(run_in "$DIRA" ts-1)"
"$SCREEN_BIN" -S "$NAME" -X screen -t two /bin/sh -c "$(run_in "$DIRB" ts-2)"
check "both fake sessions started" 'wait_for 15 "[ \"\$(count_live)\" = 2 ]"'

echo "2. save"
OUT="$("$BIN" save)"
echo "$OUT" | sed 's/^/     | /'
check "saved as screen with session name and window" \
  '[ "$(grep -c "screen $NAME, window" <<<"$OUT")" = 2 ] && grep -q "window 1:" <<<"$OUT"'

echo "3. quit screen, restore"
kill_fakes
quit_screen
wait_for 10 '! screen_ls | grep -q "\.$NAME"' || true
: > "$CLAUDE_CONFIG_DIR/invocations.log"
OUT="$("$BIN" --latest)"
echo "$OUT" | sed 's/^/     | /'
check "plan recreates the session, then adds a window" \
  'grep -q "new screen session \"$NAME\"" <<<"$OUT" && grep -q "new window in screen session \"$NAME\"" <<<"$OUT"'
check "attach hint printed" 'grep -q "screen -r $NAME" <<<"$OUT"'
check "both sessions came back" 'wait_for 15 "[ \"\$(count_live)\" = 2 ]"'
check "resumed in their folders (path with a space)" \
  'grep -qF "|$DIRA|--resume ts-1" "$CLAUDE_CONFIG_DIR/invocations.log" && grep -qF "|$DIRB|--resume ts-2" "$CLAUDE_CONFIG_DIR/invocations.log"'
check "screen session $NAME is running" 'screen_ls | grep -q "\.$NAME"'

echo "4. a live session gets new windows instead of a second session"
kill_fakes
OUT="$("$BIN" --latest --dry-run)"
check "both planned as new windows" '[ "$(grep -c "new window in screen session" <<<"$OUT")" = 2 ]'

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
