#!/bin/bash
# End-to-end tests for Ghostty, WezTerm and kitty, each skipped when the app is
# not installed. Uses stand-in Claude sessions and a throwaway config/state
# folder; opens test windows and closes them again. Apps that were not running
# before are quit afterwards. Your real sessions and snapshots are not touched.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/claude-resurrect"
T="$(mktemp -d -t claude-resurrect-it)"
# Compiled stand-in: kitty sessions are recognized by their environment, which
# macOS hides for Apple binaries such as perl.
FAKE="$T/fake-claude-bin"
cc -o "$FAKE" "$ROOT/tests/fixtures/fake-claude.c" || { echo "a C compiler (Xcode Command Line Tools) is needed"; exit 1; }
export CLAUDE_CONFIG_DIR="$T/claude"
export CLAUDE_RESURRECT_STATE_DIR="$T/state"
export CLAUDE_RESURRECT_CLAUDE_CMD="CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR $FAKE"
export CLAUDE_RESURRECT_DELAY=0.3
mkdir -p "$CLAUDE_CONFIG_DIR/sessions"

PASS=0
FAIL=0
ok()   { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }
jxa() { osascript -l JavaScript -e "$1"; }
json_str() { osascript -l JavaScript -e 'function run(a) { return JSON.stringify(a[0]) }' "$1"; }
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
tty_of_session() {
  local p
  for p in $(live_fakes); do
    grep -q "\"sessionId\":\"$1\"" "$CLAUDE_CONFIG_DIR/sessions/$p.json" && ps -o tty= -p "$p" | tr -d ' ' && return
  done
}
running() { pgrep -f "/Applications/$1.app/Contents/MacOS/" >/dev/null; }
q() { printf "'%s'" "${1//\'/\'\\\'\'}"; }
start() { echo "cd $(q "$1") && $CLAUDE_RESURRECT_CLAUDE_CMD --session-id $2"; }
mkdir_p() { mkdir -p "$1"; (cd "$1" && pwd -P); }
reset_state() { kill_fakes; rm -rf "$CLAUDE_RESURRECT_STATE_DIR"; : > "$CLAUDE_CONFIG_DIR/invocations.log"; }

CLEANUP=()
cleanup() {
  kill_fakes >/dev/null 2>&1 || true
  local c
  for c in "${CLEANUP[@]+"${CLEANUP[@]}"}"; do eval "$c" >/dev/null 2>&1 || true; done
  rm -rf "$T"
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
GH=com.mitchellh.ghostty
if [ -d /Applications/Ghostty.app ]; then
  echo "Ghostty"
  GH_WAS_RUNNING=0; running Ghostty && GH_WAS_RUNNING=1
  [ "$GH_WAS_RUNNING" = 1 ] || { open -g -a Ghostty; wait_for 15 'running Ghostty'; sleep 1; }
  GH_BEFORE="$(jxa "Application('$GH').windows.id().join(' ')")"
  close_new_ghostty="jxa \"const g = Application('$GH'); const before = '$GH_BEFORE'.split(' '); g.windows().filter(w => !before.includes(w.id())).forEach(w => g.closeWindow(w))\""
  CLEANUP+=("$close_new_ghostty")
  [ "$GH_WAS_RUNNING" = 1 ] || CLEANUP+=("jxa \"Application('$GH').quit()\"")
  G1="$(mkdir_p "$T/gh/one dir")"; G2="$(mkdir_p "$T/gh/two")"; G3="$(mkdir_p "$T/gh/three")"

  echo "1. a window with two tabs, the second split"
  jxa "
    const g = Application('$GH');
    const w = g.newWindow({withConfiguration: {initialWorkingDirectory: $(json_str "$G1"), initialInput: $(json_str "$(start "$G1" gh-1)")+'\n'}});
    delay(0.5);
    const t = g.newTab({in: w, withConfiguration: {initialWorkingDirectory: $(json_str "$G2"), initialInput: $(json_str "$(start "$G2" gh-2)")+'\n'}});
    delay(0.5);
    g.split(t.terminals[0], {direction: 'right', withConfiguration: {initialWorkingDirectory: $(json_str "$G3"), initialInput: $(json_str "$(start "$G3" gh-3)")+'\n'}});
  " >/dev/null
  check "three fake sessions started" 'wait_for 20 "[ \"\$(count_live)\" = 3 ]"'
  GT1="$(tty_of_session gh-1)"; GT2="$(tty_of_session gh-2)"; GT3="$(tty_of_session gh-3)"

  echo "2. save"
  OUT="$("$BIN" save)"; echo "$OUT" | sed 's/^/     | /'
  check "saved as Ghostty tabs and a pane" \
    'grep -q "Ghostty window 1, tab 1: fake-gh-1" <<<"$OUT" && grep -q "Ghostty window 1, tab 2: fake-gh-2" <<<"$OUT" && grep -q "Ghostty window 1, tab 2, pane 2: fake-gh-3" <<<"$OUT"'

  echo "3. kill, restore into the same tabs"
  kill_fakes; sleep 1
  OUT="$("$BIN")"; echo "$OUT" | sed 's/^/     | /'
  check "all three reuse their tab or pane" '[ "$(grep -c "same tab" <<<"$OUT")" = 3 ]'
  check "all three came back" 'wait_for 20 "[ \"\$(count_live)\" = 3 ]"'
  check "each runs on its original tty" '[ "$(tty_of_session gh-1)|$(tty_of_session gh-2)|$(tty_of_session gh-3)" = "$GT1|$GT2|$GT3" ]'

  echo "4. close the window, restore into a new one"
  kill_fakes
  eval "$close_new_ghostty" >/dev/null
  OUT="$("$BIN" --latest)"; echo "$OUT" | sed 's/^/     | /'
  check "new window, then tabs" '[ "$(grep -c "new window" <<<"$OUT")" = 1 ] && [ "$(grep -c "new tab" <<<"$OUT")" = 2 ]'
  check "all three came back" 'wait_for 20 "[ \"\$(count_live)\" = 3 ]"'
  check "resumed in their folders (path with a space)" 'grep -qF "|$G1|--resume gh-1" "$CLAUDE_CONFIG_DIR/invocations.log"'
  reset_state
  eval "$close_new_ghostty" >/dev/null
fi

# ---------------------------------------------------------------------------
WZ=/Applications/WezTerm.app/Contents/MacOS/wezterm
if [ -x "$WZ" ]; then
  echo "WezTerm"
  wz() { "$WZ" cli --no-auto-start "$@"; }
  wz_panes() { wz list --format json | grep -oE '"pane_id": ?[0-9]+' | grep -oE '[0-9]+$' | sort -n | tr '\n' ' '; }
  WZ_WAS_RUNNING=0; running WezTerm && WZ_WAS_RUNNING=1
  [ "$WZ_WAS_RUNNING" = 1 ] || { open -g -a WezTerm; wait_for 20 'wz list >/dev/null 2>&1'; }
  WZ_BEFORE=" $(wz_panes)"
  kill_new_wezterm='for p in $(wz_panes); do case "$WZ_BEFORE" in *" $p "*) ;; *) wz kill-pane --pane-id "$p";; esac; done'
  CLEANUP+=("$kill_new_wezterm")
  [ "$WZ_WAS_RUNNING" = 1 ] || CLEANUP+=("osascript -e 'quit app id \"com.github.wez.wezterm\"'")
  W1="$(mkdir_p "$T/wz/one dir")"; W2="$(mkdir_p "$T/wz/two")"

  echo "1. a window with two tabs"
  P1="$(wz spawn --new-window --cwd "$W1")"
  WIN="$(wz list --format json | tr -d ' \n' | grep -o "{\"window_id\":[0-9]*,\"tab_id\":[0-9]*,\"pane_id\":$P1," | grep -o 'window_id":[0-9]*' | cut -d: -f2)"
  P2="$(wz spawn --window-id "$WIN" --cwd "$W2")"
  wz send-text --pane-id "$P1" --no-paste "$(start "$W1" wz-1)
"
  wz send-text --pane-id "$P2" --no-paste "$(start "$W2" wz-2)
"
  check "two fake sessions started" 'wait_for 20 "[ \"\$(count_live)\" = 2 ]"'
  WT1="$(tty_of_session wz-1)"; WT2="$(tty_of_session wz-2)"

  echo "2. save"
  OUT="$("$BIN" save)"; echo "$OUT" | sed 's/^/     | /'
  check "saved as WezTerm tabs" 'grep -q "WezTerm window 1, tab 1: fake-wz-1" <<<"$OUT" && grep -q "WezTerm window 1, tab 2: fake-wz-2" <<<"$OUT"'

  echo "3. kill, restore into the same tabs"
  kill_fakes; sleep 1
  OUT="$("$BIN")"; echo "$OUT" | sed 's/^/     | /'
  check "both reuse their tab" '[ "$(grep -c "same tab" <<<"$OUT")" = 2 ]'
  check "both came back" 'wait_for 20 "[ \"\$(count_live)\" = 2 ]"'
  check "each runs on its original tty" '[ "$(tty_of_session wz-1)|$(tty_of_session wz-2)" = "$WT1|$WT2" ]'

  echo "4. close the window, restore into a new one"
  kill_fakes
  eval "$kill_new_wezterm"
  OUT="$("$BIN" --latest)"; echo "$OUT" | sed 's/^/     | /'
  check "new window, then a tab" 'grep -q "fake-wz-1.*-> new window" <<<"$OUT" && grep -q "fake-wz-2.*-> new tab" <<<"$OUT"'
  check "both came back" 'wait_for 20 "[ \"\$(count_live)\" = 2 ]"'
  check "resumed in their folders (path with a space)" 'grep -qF "|$W1|--resume wz-1" "$CLAUDE_CONFIG_DIR/invocations.log"'
  reset_state
  eval "$kill_new_wezterm"
fi

# ---------------------------------------------------------------------------
if [ -d /Applications/kitty.app ]; then
  echo "kitty"
  KITTY_WAS_RUNNING=0; pgrep -x kitty >/dev/null && KITTY_WAS_RUNNING=1
  K1="$(mkdir_p "$T/kitty/one dir")"; K2="$(mkdir_p "$T/kitty/two")"
  KNEW="$T/kitty-pids-before"; pgrep -x kitty | sort > "$KNEW" || true
  quit_new_kitty='for p in $(pgrep -x kitty); do grep -qx "$p" "$KNEW" || kill "$p"; done'
  CLEANUP+=("$quit_new_kitty")
  in_kitty() { local p; p="$(live_fakes | sed -n 1p)"; [ -n "$p" ] && ps -ww -E -p "$p" -o command= | grep -q KITTY_WINDOW_ID=; }

  echo "1. kitty with two tabs (from a session file)"
  # (double quotes outside: the commands contain single quotes)
  printf 'new_tab k1\nlaunch --cwd %s /bin/sh -c "%s"\nnew_tab k2\nlaunch --cwd %s /bin/sh -c "%s"\n' \
    "$(q "$K1")" "$(start "$K1" kt-1); exec /bin/sh" "$(q "$K2")" "$(start "$K2" kt-2); exec /bin/sh" > "$T/k.conf"
  open -n -a /Applications/kitty.app --args --session "$T/k.conf"
  check "two fake sessions started" 'wait_for 25 "[ \"\$(count_live)\" = 2 ]"'

  echo "2. save"
  OUT="$("$BIN" save)"; echo "$OUT" | sed 's/^/     | /'
  check "saved as kitty sessions" '[ "$(grep -c "kitty: fake-kt-" <<<"$OUT")" = 2 ]'

  echo "3. quit kitty, restore"
  kill_fakes
  eval "$quit_new_kitty"
  wait_for 10 '[ -z "$(pgrep -x kitty | grep -vxF -f "$KNEW")" ]' || true
  OUT="$(SHELL=/bin/sh "$BIN" --latest)"; echo "$OUT" | sed 's/^/     | /'
  check "a new kitty window, then a tab" 'grep -q "fake-kt-1.*new window in kitty" <<<"$OUT" && grep -q "fake-kt-2.*new tab in kitty" <<<"$OUT"'
  check "both came back" 'wait_for 25 "[ \"\$(count_live)\" = 2 ]"'
  check "they run inside kitty" 'in_kitty'
  check "resumed in their folders (path with a space)" \
    'grep -qF "|$K1|--resume kt-1" "$CLAUDE_CONFIG_DIR/invocations.log" && grep -qF "|$K2|--resume kt-2" "$CLAUDE_CONFIG_DIR/invocations.log"'
  reset_state
  eval "$quit_new_kitty"
fi

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
