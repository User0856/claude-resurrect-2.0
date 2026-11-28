#!/bin/bash
# End-to-end test against the real iTerm2, using tests/fixtures/fake-claude in
# place of Claude Code and a throwaway config/state folder. It opens a test
# window with two tabs, saves, kills the fake sessions, restores into the same
# tabs, then closes the window and restores into a new one. Your real sessions
# and snapshots are not touched.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/claude-resurrect"
FAKE="$ROOT/tests/fixtures/fake-claude"
T="$(mktemp -d -t claude-resurrect-it)"
export CLAUDE_CONFIG_DIR="$T/claude"
export CLAUDE_RESURRECT_STATE_DIR="$T/state"
export CLAUDE_RESURRECT_CLAUDE_CMD="CLAUDE_CONFIG_DIR=$CLAUDE_CONFIG_DIR $FAKE"
export CLAUDE_RESURRECT_DELAY=0.2
mkdir -p "$T/work/dir one" "$T/work/two" "$CLAUDE_CONFIG_DIR/sessions"
DIR1="$(cd "$T/work/dir one" && pwd -P)"
DIR2="$(cd "$T/work/two" && pwd -P)"

PASS=0
FAIL=0
ok()   { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }

jxa() { osascript -l JavaScript -e "$1"; }
json_str() { osascript -l JavaScript -e 'function run(a) { return JSON.stringify(a[0]) }' "$1"; }
field() { plutil -extract "$2" raw -o - "$1" 2>/dev/null; }   # field <json file> <key.path>
field_json() { plutil -extract "$2" json -o - "$1" 2>/dev/null; }

wait_for() { # wait_for <seconds> <bash condition>
  local deadline=$((SECONDS + $1))
  while ! eval "$2"; do
    [ $SECONDS -ge $deadline ] && return 1
    sleep 0.2
  done
}

live_fakes() { # pids of running fake sessions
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

WIN=""
cleanup() {
  kill_fakes >/dev/null 2>&1 || true
  [ -n "$WIN" ] && jxa "try { Application('com.googlecode.iterm2').windows.byId($WIN).close() } catch (e) {}" >/dev/null 2>&1 || true
  [ -n "${WIN2:-}" ] && jxa "try { Application('com.googlecode.iterm2').windows.byId($WIN2).close() } catch (e) {}" >/dev/null 2>&1 || true
  rm -rf "$T"
}
trap cleanup EXIT

q() { printf "'%s'" "${1//\'/\'\\\'\'}"; }
START1="cd $(q "$DIR1") && $CLAUDE_RESURRECT_CLAUDE_CMD --session-id it-s1 --model haiku --dangerously-skip-permissions"
START2="cd $(q "$DIR2") && $CLAUDE_RESURRECT_CLAUDE_CMD --session-id it-s2 'an initial prompt'"

echo "1. open a test window with two fake Claude sessions"
read -r WIN G1 G2 TTY1 TTY2 < <(jxa "
  const it = Application('com.googlecode.iterm2');
  const w = it.createWindowWithDefaultProfile();
  const s1 = w.currentSession();
  s1.write({text: $(json_str "$START1")});
  const s2 = w.createTabWithDefaultProfile().currentSession();
  s2.write({text: $(json_str "$START2")});
  [w.id(), s1.id(), s2.id(), s1.tty(), s2.tty()].join(' ');
")
check "test window opened" '[ -n "$WIN" ] && [ -n "$G2" ]'
check "both fake sessions started" 'wait_for 15 "[ \"\$(count_live)\" = 2 ]"'

echo "2. save"
OUT="$("$BIN" save)"
check "save reports 2 sessions" 'grep -q "Saved: 2 session(s)" <<<"$OUT"'
SNAP="$(ls "$CLAUDE_RESURRECT_STATE_DIR"/history/*.json | tail -1)"
check "snapshot maps session 1 to tab 1" \
  '[ "$(field "$SNAP" entries.0.sessionId)|$(field "$SNAP" entries.0.itermSessionId)|$(field "$SNAP" entries.0.cwd)" = "it-s1|$G1|$DIR1" ]'
check "snapshot maps session 2 to tab 2" \
  '[ "$(field "$SNAP" entries.1.sessionId)|$(field "$SNAP" entries.1.itermSessionId)|$(field "$SNAP" entries.1.cwd)" = "it-s2|$G2|$DIR2" ]'
check "snapshot keeps safe flags" \
  '[ "$(field_json "$SNAP" entries.0.args)" = "[\"--model\",\"haiku\",\"--dangerously-skip-permissions\"]" ]'
check "snapshot drops the initial prompt" '[ "$(field_json "$SNAP" entries.1.args)" = "[]" ]'

echo "3. restore while running changes nothing"
OUT="$("$BIN")"
check "both reported as already running" '[ "$(grep -c "already running" <<<"$OUT")" = 2 ] && grep -q "Nothing to restore" <<<"$OUT"'

echo "4. kill the sessions, restore into the same tabs"
kill_fakes
: > "$CLAUDE_CONFIG_DIR/invocations.log"
OUT="$("$BIN")"
echo "$OUT" | sed 's/^/     | /'
check "plan uses the same tabs" '[ "$(grep -c "same tab" <<<"$OUT")" = 2 ]'
check "both sessions came back" 'wait_for 15 "[ \"\$(count_live)\" = 2 ]"'
check "session 1 resumed with its flags in its directory (path with a space)" \
  'grep -qF "|$DIR1|--resume it-s1 --model haiku --dangerously-skip-permissions" "$CLAUDE_CONFIG_DIR/invocations.log"'
check "session 2 resumed in its directory" \
  'grep -qF "|$DIR2|--resume it-s2" "$CLAUDE_CONFIG_DIR/invocations.log"'
check "resumed processes run on the original ttys" \
  '[ "$(for p in $(live_fakes); do ps -o tty= -p $p; done | sort | tr -d " " | tr "\n" " ")" = "$(printf "%s\n%s\n" "${TTY1#/dev/}" "${TTY2#/dev/}" | sort | tr "\n" " ")" ]'

echo "5. running it again is a no-op"
OUT="$("$BIN")"
check "nothing to restore" 'grep -q "Nothing to restore" <<<"$OUT"'

echo "6. close the window, restore into a new one"
kill_fakes
jxa "Application('com.googlecode.iterm2').windows.byId($WIN).close()" >/dev/null
WIN=""
BEFORE="$(jxa "Application('com.googlecode.iterm2').windows.id().join(' ')")"
: > "$CLAUDE_CONFIG_DIR/invocations.log"
OUT="$("$BIN" --latest)"
echo "$OUT" | sed 's/^/     | /'
check "plan opens a new window" 'grep -q "new window" <<<"$OUT"'
check "both sessions came back" 'wait_for 15 "[ \"\$(count_live)\" = 2 ]"'
WIN2="$(jxa "const ids = Application('com.googlecode.iterm2').windows.id(); const before = '$BEFORE'.split(' ').map(Number); String(ids.filter(i => !before.includes(i))[0] || '')")"
check "new window has both tabs" '[ -n "$WIN2" ] && [ "$(jxa "Application(\"com.googlecode.iterm2\").windows.byId($WIN2).tabs().length")" = 2 ]'
check "both resumed with --resume" '[ "$(grep -c -- "--resume it-s" "$CLAUDE_CONFIG_DIR/invocations.log")" = 2 ]'

echo "7. a stale session file (process gone) is not treated as live"
kill_fakes
OUT="$("$BIN" --dry-run --latest)"
check "dry run plans both again" '[ "$(grep -c "would" <<<"$OUT")" = 2 ]'

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
