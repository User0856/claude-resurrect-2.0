#!/bin/bash
# End-to-end test for Terminal.app, tmux and the fallback for other terminals,
# using tests/fixtures/fake-claude in place of Claude Code and a throwaway
# config/state folder. It opens two Terminal windows and a private tmux server
# (socket "claude-resurrect-test"), saves, kills the fake sessions, restores
# into the same tabs and panes, then closes everything and restores again.
# Your real sessions, tmux sessions and snapshots are not touched.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/claude-resurrect"
FAKE="$ROOT/tests/fixtures/fake-claude"
T="$(mktemp -d -t claude-resurrect-it)"
export CLAUDE_CONFIG_DIR="$T/claude"
export CLAUDE_RESURRECT_STATE_DIR="$T/state"
export CLAUDE_RESURRECT_CLAUDE_CMD="CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR $FAKE"
export CLAUDE_RESURRECT_DELAY=0.2
export CLAUDE_RESURRECT_TERMINAL=terminal   # where the "other terminal" session goes
mkdir -p "$T/work/dir one" "$T/work/two" "$T/work/x" "$T/work/other" "$CLAUDE_CONFIG_DIR/sessions"
DIR1="$(cd "$T/work/dir one" && pwd -P)"
DIR2="$(cd "$T/work/two" && pwd -P)"
DIRX="$(cd "$T/work/x" && pwd -P)"
DIRO="$(cd "$T/work/other" && pwd -P)"

TMUX_BIN="${CLAUDE_RESURRECT_TMUX:-$(command -v tmux || ls /opt/homebrew/bin/tmux /usr/local/bin/tmux 2>/dev/null | head -1 || true)}"
[ -x "$TMUX_BIN" ] || { echo "tmux is needed for this test"; exit 1; }
SOCK=claude-resurrect-test
tm() { env -u TMUX "$TMUX_BIN" -L "$SOCK" "$@"; }

PASS=0
FAIL=0
ok()   { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }

jxa() { osascript -l JavaScript -e "$1"; }
json_str() { osascript -l JavaScript -e 'function run(a) { return JSON.stringify(a[0]) }' "$1"; }
field() { plutil -extract "$2" raw -o - "$1" 2>/dev/null; }

wait_for() { # wait_for <seconds> <bash condition>
  local deadline=$((SECONDS + $1))
  while ! eval "$2"; do
    [ $SECONDS -ge $deadline ] && return 1
    sleep 0.2
  done
}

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
tty_of_session() { # tty_of_session <session id>: tty of the live fake running it
  local p
  for p in $(live_fakes); do
    grep -q "\"sessionId\":\"$1\"" "$CLAUDE_CONFIG_DIR/sessions/$p.json" && ps -o tty= -p "$p" | tr -d ' ' && return
  done
}
terminal_ttys() { jxa "Application('com.apple.Terminal').windows.tabs.tty().flat().join(' ')"; }

TERM_BEFORE=""
TERM_WAS_RUNNING=0
pgrep -xq Terminal && TERM_WAS_RUNNING=1
cleanup() {
  kill_fakes >/dev/null 2>&1 || true
  tm kill-server >/dev/null 2>&1 || true
  # Close only the Terminal windows this test opened.
  jxa "const t = Application('com.apple.Terminal'); const before = '$TERM_BEFORE'.split(' ').filter(Boolean).map(Number);
       t.windows().filter(w => !before.includes(w.id())).forEach(w => { try { w.close() } catch (e) {} })" >/dev/null 2>&1 || true
  [ "$TERM_WAS_RUNNING" = 1 ] || jxa "delay(1); Application('com.apple.Terminal').quit()" >/dev/null 2>&1 || true
  rm -rf "$T"
}
trap cleanup EXIT

q() { printf "'%s'" "${1//\'/\'\\\'\'}"; }
start() { echo "cd $(q "$1") && $CLAUDE_RESURRECT_CLAUDE_CMD --session-id $2 ${3:-}"; }

open -g -a Terminal
wait_for 10 'jxa "Application(\"com.apple.Terminal\").running()" | grep -q true'
TERM_BEFORE="$(jxa "Application('com.apple.Terminal').windows.id().join(' ')")"

echo "1. two Terminal windows, a tmux server with three panes, and one session in a terminal nobody can script"
read -r TT1 TT2 < <(jxa "
  const t = Application('com.apple.Terminal');
  const a = t.doScript($(json_str "$(start "$DIR1" tt-1 '--model haiku')"));
  const b = t.doScript($(json_str "$(start "$DIR2" tt-2)"));
  [a.tty(), b.tty()].join(' ');
")
tm new-session -d -s crt -c "$DIRX"
tm send-keys -t crt:0.0 -l "$(start "$DIRX" tx-1)"; tm send-keys -t crt:0.0 Enter
tm split-window -t crt:0 -c "$DIRX"
tm send-keys -t crt:0.1 -l "$(start "$DIRX" tx-2)"; tm send-keys -t crt:0.1 Enter
tm new-window -t crt: -c "$DIRX"
tm send-keys -t crt:1.0 -l "$(start "$DIRX" tx-3)"; tm send-keys -t crt:1.0 Enter
# `script` gives the session a terminal of its own that belongs to no known app.
tm new-window -t crt: -c "$DIRO"
tm send-keys -t crt:2.0 -l "script -q /dev/null /bin/sh -c \"$(start "$DIRO" to-1)\""; tm send-keys -t crt:2.0 Enter
check "all six fake sessions started" 'wait_for 20 "[ \"\$(count_live)\" = 6 ]"'
TX1="$(tty_of_session tx-1)"; TX2="$(tty_of_session tx-2)"; TX3="$(tty_of_session tx-3)"

echo "2. save"
OUT="$("$BIN" save)"
echo "$OUT" | sed 's/^/     | /'
check "save reports 6 sessions" 'grep -q "Saved: 6 session(s)" <<<"$OUT"'
SNAP="$(ls "$CLAUDE_RESURRECT_STATE_DIR"/history/*.json | tail -1)"
terminal_of() { local i; for i in 0 1 2 3 4 5; do [ "$(field "$SNAP" entries.$i.sessionId)" = "$1" ] && field "$SNAP" entries.$i.terminal && return; done; }
check "Terminal sessions saved as Terminal" '[ "$(terminal_of tt-1)|$(terminal_of tt-2)" = "terminal|terminal" ]'
check "tmux sessions saved as tmux" '[ "$(terminal_of tx-1)|$(terminal_of tx-2)|$(terminal_of tx-3)" = "tmux|tmux|tmux" ]'
check "the session under script saved as another terminal" '[ "$(terminal_of to-1)" = "other" ]'
check "tmux session name and pane recorded" 'grep -q "\"session\": \"crt\"" "$SNAP" && grep -q "\"paneIndex\": 1" "$SNAP"'

echo "3. restore while running changes nothing"
OUT="$("$BIN")"
check "all six reported as already running" '[ "$(grep -c "already running" <<<"$OUT")" = 6 ]'

echo "4. kill the sessions, restore into the same tabs and panes"
kill_fakes
: > "$CLAUDE_CONFIG_DIR/invocations.log"
OUT="$("$BIN")"
echo "$OUT" | sed 's/^/     | /'
check "Terminal tabs reused by folder" '[ "$(grep "Terminal window" <<<"$OUT" | grep -c "same tab")" = 2 ]'
check "tmux panes reused" '[ "$(grep -c "same pane" <<<"$OUT")" = 3 ]'
check "other-terminal session goes to a new Terminal window" 'grep "to-1\|other" <<<"$OUT" | grep -q "new window in Terminal"'
check "all six came back" 'wait_for 20 "[ \"\$(count_live)\" = 6 ]"'
check "Terminal sessions run on their original ttys" '[ "/dev/$(tty_of_session tt-1)|/dev/$(tty_of_session tt-2)" = "$TT1|$TT2" ]'
check "tmux sessions run in their original panes" '[ "$(tty_of_session tx-1)|$(tty_of_session tx-2)|$(tty_of_session tx-3)" = "$TX1|$TX2|$TX3" ]'
check "the other-terminal session now runs in a Terminal tab" 'terminal_ttys | grep -q "/dev/$(tty_of_session to-1)"'
check "flags carried over in Terminal" 'grep -qF "|$DIR1|--resume tt-1 --model haiku" "$CLAUDE_CONFIG_DIR/invocations.log"'

echo "5. running it again is a no-op"
OUT="$("$BIN")"
check "nothing to restore" 'grep -q "Nothing to restore" <<<"$OUT"'

echo "6. --match and --into, dry run"
OUT="$("$BIN" --dry-run --latest --match tx- )"
check "--match left out 3" 'grep -q "3 session(s) left out by --match" <<<"$OUT"'
kill_fakes
OUT="$("$BIN" --dry-run --latest --into tmux)"
check "--into tmux plans tmux for Terminal sessions" 'grep -q "new tmux session \"claude-terminal-1\"" <<<"$OUT"'

echo "7. close everything, restore from scratch"
tm kill-server
jxa "const t = Application('com.apple.Terminal'); const before = '$TERM_BEFORE'.split(' ').filter(Boolean).map(Number);
     t.windows().filter(w => !before.includes(w.id())).forEach(w => w.close())" >/dev/null
: > "$CLAUDE_CONFIG_DIR/invocations.log"
OUT="$("$BIN" --latest)"
echo "$OUT" | sed 's/^/     | /'
check "tmux session recreated with a split and a window" \
  'grep -q "new tmux session \"crt\"" <<<"$OUT" && grep -q "new pane in tmux session" <<<"$OUT" && grep -q "new window in tmux session" <<<"$OUT"'
check "Terminal sessions get new windows" '[ "$(grep "Terminal window" <<<"$OUT" | grep -c "new window")" = 2 ]'
check "attach hint printed" 'grep -q "attach -t crt" <<<"$OUT"'
check "all six came back" 'wait_for 20 "[ \"\$(count_live)\" = 6 ]"'
check "tmux has session crt with 2 windows and 3 panes" \
  '[ "$(tm list-windows -t crt | wc -l | tr -d " ")|$(tm list-panes -s -t crt | wc -l | tr -d " ")" = "2|3" ]'
check "all resumed with --resume" '[ "$(grep -c -- "--resume t" "$CLAUDE_CONFIG_DIR/invocations.log")" = 6 ]'

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
