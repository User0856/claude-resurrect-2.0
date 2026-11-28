#!/bin/bash
# End-to-end test with REAL Claude Code sessions (uses a little Haiku usage).
#
# Opens a test iTerm2 window with 5 tabs running named `claude --model haiku`
# sessions (3 in one folder, 2 in another), gives each a code word to remember,
# then simulates a reboot twice:
#   A. the Claude processes die but the tabs stay (iTerm2 restored its tabs)
#   B. the whole window is gone (iTerm2 did not restore it)
# After each, it runs claude-resurrect and checks that every session is back in
# its folder and tab order, with the same session ID, still knows its code word,
# and has its tab name back.
#
# Snapshots go to a throwaway folder. Your other Claude sessions keep running
# and are reported as "already running".
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$ROOT/bin/claude-resurrect"
# Test folders live inside the repo so they inherit its Claude "trusted folder"
# status (a folder Claude does not trust shows a prompt that defaults to "No").
mkdir -p "$ROOT/.e2e-tmp"
T="$(mktemp -d "$ROOT/.e2e-tmp/run.XXXXXX")"
T="$(cd "$T" && pwd -P)"
export CLAUDE_RESURRECT_STATE_DIR="$T/state"
export CLAUDE_RESURRECT_DELAY=0.5
CLAUDE_HOME="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
mkdir -p "$T/repo-alpha" "$T/repo-beta"

N="${E2E_TABS:-5}"
DIRS=("$T/repo-alpha" "$T/repo-alpha" "$T/repo-alpha" "$T/repo-beta" "$T/repo-beta")
NAMES=("alpha-one" "alpha two" "alpha-three" "beta one" "beta-two")
WORDS=("MANGO-4417" "CEDAR-9032" "ORBIT-2265" "PIXEL-7781" "TULIP-5508")

PASS=0; FAIL=0
ok()   { PASS=$((PASS + 1)); echo "  ok   $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL $1"; }
log()  { echo "$*"; }

jxa() { osascript -l JavaScript -e "$1" 2>&1; }
jstr() { osascript -l JavaScript -e 'function run(a) { return JSON.stringify(a[0]) }' "$1"; }
FIND_SESSION='function find(g) { const it = Application("com.googlecode.iterm2"); for (const w of it.windows()) for (const t of w.tabs()) for (const s of t.sessions()) if (s.id() === g) return s; return null; }'
type_text() { jxa "$FIND_SESSION; find($(jstr "$1")).write({text: $(jstr "$2"), newline: false}); ''" >/dev/null; }
press_enter() { jxa "$FIND_SESSION; find($(jstr "$1")).write({text: '\r', newline: false}); ''" >/dev/null; }
screen() { jxa "$FIND_SESSION; find($(jstr "$1")).contents()"; }
tab_title() { jxa "$FIND_SESSION; find($(jstr "$1")).name()"; }

wait_for() { # wait_for <seconds> <condition>
  local deadline=$((SECONDS + $1))
  while ! eval "$2"; do [ $SECONDS -ge $deadline ] && return 1; sleep 1; done
}

json_field() { # json_field <file> <key>; prints nothing if missing (plutil reports errors on stdout)
  local v
  [ -f "$1" ] && v="$(plutil -extract "$2" raw -o - "$1" 2>/dev/null)" && printf '%s' "$v"
  return 0
}
claude_pid_on() { # pid of the claude session on a tty (e.g. /dev/ttys012): the one with a session file
  local p
  for p in $(ps -t "${1#/dev/}" -o pid=,args= 2>/dev/null | awk '$2 == "claude" { print $1 }'); do
    [ -f "$CLAUDE_HOME/sessions/$p.json" ] && { echo "$p"; return 0; }
  done
  return 0
}
session_of_pid() { json_field "$CLAUDE_HOME/sessions/$1.json" sessionId; }
cwd_of_pid() { json_field "$CLAUDE_HOME/sessions/$1.json" cwd; }
# Tab name without Claude's leading activity marker (e.g. "✳ ").
tab_name() { tab_title "$1" | sed -E 's/^[^[:alnum:]]+ //'; }
transcript() { echo "$CLAUDE_HOME/projects/$(echo "$2" | sed 's/[^A-Za-z0-9]/-/g')/$1.jsonl"; } # <id> <cwd>

# Claude asks whether to trust a folder it does not know. Never answer for the
# user: stop the test instead.
TRUST_PROMPT=0
check_trust_prompt() {
  if screen "$1" | grep -qiE 'trust this folder|Accessing workspace|folder isn.t trusted'; then TRUST_PROMPT=1; return 0; fi
  return 1
}

# Sends a prompt and waits until the transcript contains <expect>.
ask() { # ask <guid> <session-id> <cwd> <prompt> <expect>
  local guid="$1" id="$2" cwd="$3" prompt="$4" expect="$5" f tty
  f="$(transcript "$id" "$cwd")"
  tty="$(jxa "$FIND_SESSION; find($(jstr "$guid")).tty()")"
  if [ -z "$(claude_pid_on "$tty")" ]; then
    echo "     debug: Claude is not running in that tab; not typing into a shell" >&2
    return 1
  fi
  type_text "$guid" "$prompt"; sleep 1; press_enter "$guid"
  local tries=0
  until [ -f "$f" ] && grep -qF -- "$expect" "$f"; do
    tries=$((tries + 1))
    [ $tries -eq 12 ] && press_enter "$guid"   # Enter swallowed while the UI was redrawing
    if [ $tries -ge 90 ]; then
      echo "     debug: waited for '$expect' in $f (exists: $([ -f "$f" ] && echo yes || echo no))" >&2
      ls "$(dirname "$f")" 2>&1 | head -5 | sed 's/^/     debug: /' >&2
      return 1
    fi
    sleep 1
  done
}

WIN=""; WIN2=""
kill_test_sessions() {
  local g pid
  for g in "${GUIDS[@]:-}"; do
    [ -n "$g" ] || continue
    pid="$(claude_pid_on "$(jxa "$FIND_SESSION; const s = find($(jstr "$g")); s ? s.tty() : ''")")"
    [ -n "$pid" ] && kill -HUP "$pid" 2>/dev/null
  done
  wait_for 20 '[ -z "$(for g in "${GUIDS[@]}"; do claude_pid_on "$(jxa "$FIND_SESSION; const s = find($(jstr "$g")); s ? s.tty() : \"\"")"; done)" ]'
}
cleanup() {
  kill_test_sessions >/dev/null 2>&1
  for w in "$WIN" "$WIN2"; do
    [ -n "$w" ] && jxa "try { Application('com.googlecode.iterm2').windows.byId($w).close() } catch (e) {}" >/dev/null
  done
  # Remove the test folders and the conversation files Claude kept for them.
  local d
  for d in "${DIRS[@]}"; do rm -rf "$CLAUDE_HOME/projects/$(echo "$d" | sed 's/[^A-Za-z0-9]/-/g')"; done
  rm -rf "$T"
  rmdir "$ROOT/.e2e-tmp" 2>/dev/null
}
trap cleanup EXIT

# ---------------------------------------------------------------------------
log "1. Open a test window with $N named Claude sessions"
WIN="$(jxa "Application('com.googlecode.iterm2').createWindowWithDefaultProfile().id()")"
GUIDS=(); TTYS=()
for i in $(seq 0 $((N - 1))); do
  if [ "$i" = 0 ]; then
    read -r g tty < <(jxa "const s = Application('com.googlecode.iterm2').windows.byId($WIN).currentSession(); s.id() + ' ' + s.tty()")
  else
    read -r g tty < <(jxa "const s = Application('com.googlecode.iterm2').windows.byId($WIN).createTabWithDefaultProfile().currentSession(); s.id() + ' ' + s.tty()")
  fi
  GUIDS+=("$g"); TTYS+=("$tty")
  type_text "$g" "cd '${DIRS[$i]}' && claude --model haiku --name '${NAMES[$i]}'"; press_enter "$g"
done

SIDS=(); PIDS=()
for i in $(seq 0 $((N - 1))); do
  wait_for 40 '{ check_trust_prompt "${GUIDS[$i]}" || { p="$(claude_pid_on "${TTYS[$i]}")"; [ -n "$p" ] && [ -n "$(session_of_pid "$p")" ]; }; }'
  if [ "$TRUST_PROMPT" = 1 ]; then
    fail "Claude asked whether to trust ${DIRS[$i]}; the test will not answer for you. Trust a parent folder of the repo and rerun."
    exit 1
  fi
  p="$(claude_pid_on "${TTYS[$i]}")"; PIDS+=("$p"); SIDS+=("$(session_of_pid "$p")")
done
started=0; for id in "${SIDS[@]}"; do [ -n "$id" ] && started=$((started + 1)); done
if [ "$started" = "$N" ]; then ok "$N Claude sessions started"; else fail "only $started of $N sessions started"; exit 1; fi
sleep 3

log "2. Give each session a code word to remember"
for i in $(seq 0 $((N - 1))); do
  if ask "${GUIDS[$i]}" "${SIDS[$i]}" "${DIRS[$i]}" "Remember this code word for later: ${WORDS[$i]}. Reply with just: STORED-$i" "STORED-$i"; then
    ok "tab $((i + 1)) (${NAMES[$i]}) stored ${WORDS[$i]}"
  else
    fail "tab $((i + 1)) did not answer"
  fi
done
sleep 2
TITLES_BEFORE=(); for g in "${GUIDS[@]}"; do TITLES_BEFORE+=("$(tab_name "$g")"); done
log "   tab names before: $(printf '[%s] ' "${TITLES_BEFORE[@]}")"

log "3. Autosave (two checks in a row, like the background agent)"
"$BIN" save --auto --quiet; sleep 1; "$BIN" save --auto --quiet
SNAP="$(ls "$CLAUDE_RESURRECT_STATE_DIR"/history/*.json 2>/dev/null | tail -1)"
missing=0; for id in "${SIDS[@]}"; do grep -q "\"$id\"" "$SNAP" 2>/dev/null || missing=$((missing + 1)); done
[ -n "$SNAP" ] && [ $missing = 0 ] && ok "snapshot holds all $N test sessions" || fail "snapshot is missing $missing test session(s)"

verify_restored() { # verify_restored <label> <guid...>  (guids in original tab order)
  local label="$1"; shift
  local gs=("$@") i tty p
  for i in $(seq 0 $((N - 1))); do
    tty="$(jxa "$FIND_SESSION; find($(jstr "${gs[$i]}")).tty()")"
    if ! wait_for 60 '[ -n "$(claude_pid_on "$tty")" ] && [ -n "$(session_of_pid "$(claude_pid_on "$tty")")" ]'; then
      fail "$label: tab $((i + 1)) has no Claude running"; continue
    fi
    p="$(claude_pid_on "$tty")"
    if [ "$(session_of_pid "$p")" = "${SIDS[$i]}" ] && [ "$(cwd_of_pid "$p")" = "${DIRS[$i]}" ]; then
      ok "$label: tab $((i + 1)) resumed session ${SIDS[$i]:0:8} in $(basename "${DIRS[$i]}")"
    else
      fail "$label: tab $((i + 1)) runs $(session_of_pid "$p") in $(cwd_of_pid "$p"), expected ${SIDS[$i]} in ${DIRS[$i]}"
    fi
  done
  sleep 4
  for i in $(seq 0 $((N - 1))); do
    if ask "${gs[$i]}" "${SIDS[$i]}" "${DIRS[$i]}" "What code word did I ask you to remember? Reply as RECALL-$label-$i=<word>" "RECALL-$label-$i=${WORDS[$i]}"; then
      ok "$label: tab $((i + 1)) still remembers ${WORDS[$i]}"
    else
      fail "$label: tab $((i + 1)) did not recall its code word"
    fi
  done
  sleep 2
  for i in $(seq 0 $((N - 1))); do
    local now; now="$(tab_name "${gs[$i]}")"
    if [ "$now" = "${TITLES_BEFORE[$i]}" ]; then ok "$label: tab $((i + 1)) name is back: $now"
    else fail "$label: tab $((i + 1)) name is '$now', was '${TITLES_BEFORE[$i]}'"; fi
  done
}

log "4. Reboot simulation A: Claude processes die, tabs stay"
kill_test_sessions && ok "all $N test sessions stopped" || fail "could not stop test sessions"
OUT="$("$BIN")"; echo "$OUT" | sed 's/^/     | /'
[ "$(grep -c 'same tab' <<<"$OUT")" = $N ] && ok "plan: all $N back into their own tabs" || fail "plan did not reuse all $N tabs"
verify_restored A "${GUIDS[@]}"

log "5. Reboot simulation B: the whole window is gone"
kill_test_sessions
jxa "Application('com.googlecode.iterm2').windows.byId($WIN).close()" >/dev/null; WIN=""
BEFORE="$(jxa "Application('com.googlecode.iterm2').windows.id().join(',')")"
OUT="$("$BIN")"; echo "$OUT" | sed 's/^/     | /'
grep -q 'new window' <<<"$OUT" && ok "plan: a new window" || fail "plan did not open a new window"
WIN2="$(jxa "const b = [$BEFORE]; String(Application('com.googlecode.iterm2').windows.id().filter(i => !b.includes(i))[0] || '')")"
NEWG=($(jxa "Application('com.googlecode.iterm2').windows.byId($WIN2).tabs().map(t => t.currentSession().id()).join(' ')"))
[ "${#NEWG[@]}" = $N ] && ok "new window has $N tabs" || fail "new window has ${#NEWG[@]} tabs"
GUIDS=("${NEWG[@]}")
verify_restored B "${NEWG[@]}"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
