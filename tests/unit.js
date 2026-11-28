// Unit tests for the pure logic in bin/claude-resurrect.
// Run: osascript -l JavaScript tests/unit.js <path-to-bin/claude-resurrect>
ObjC.import('Foundation');
ObjC.import('stdlib');

function loadLib(path) {
  const src = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null).js
    .replace(/^#!.*\n/, '');
  const names = ['shellQuote', 'parseEtime', 'filterArgs', 'sessionGuidFromEnv', 'positionFromEnv',
    'isSameProcess', 'buildSnapshot', 'snapshotSignature', 'decideSave', 'selectSnapshot', 'historyToPrune',
    'buildCommand', 'planRestore', 'parsePsLines', 'parseEnvLines', 'idleTtysFromPs', 'bootTimeFromSysctl',
    'historyFileName', 'parseArgs', 'termOf', 'normalizeTarget', 'appLabelFromEnv', 'restoreTarget', 'pickFallback',
    'entryMatches', 'tmuxSessionFor', 'parseTmuxPanes', 'tmuxSocketArgs', 'shellPidsByTty', 'parseLsofCwd', 'hookSnippet', 'withoutHook', 'sessionsToRemind', 'completionScript', 'parseScreenLs', 'shellWrap', 'versionAtLeast', 'panesOf', 'parseWeztermList', 'kittySession'];
  // eslint-disable-next-line no-eval
  return eval(src + '\n;({' + names.join(',') + '})');
}

const results = { pass: 0, fail: 0, failures: [] };
function test(name, fn) {
  try { fn(); results.pass++; } catch (e) { results.fail++; results.failures.push(name + ': ' + e.message); }
}
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'expected ' + b + ', got ' + a);
}
function ok(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }

function run(argv) {
  const L = loadLib(argv[0]);
  const NOW = Date.parse('2026-11-28T12:00:00Z');

  // ---- shellQuote ----
  test('shellQuote leaves safe strings alone', () => eq(L.shellQuote('/Users/a/b-c_d.e'), '/Users/a/b-c_d.e'));
  test('shellQuote quotes spaces', () => eq(L.shellQuote('/Users/a/My Project'), "'/Users/a/My Project'"));
  test('shellQuote escapes single quotes', () => eq(L.shellQuote("it's"), "'it'\\''s'"));
  test('shellQuote quotes $ and backticks', () => eq(L.shellQuote('a$(rm)`x`'), "'a$(rm)`x`'"));
  test('shellQuote quotes empty string', () => eq(L.shellQuote(''), "''"));

  // ---- parseEtime ----
  test('parseEtime mm:ss', () => eq(L.parseEtime('03:30'), 210));
  test('parseEtime hh:mm:ss', () => eq(L.parseEtime('01:00:05'), 3605));
  test('parseEtime d-hh:mm:ss', () => eq(L.parseEtime('02-23:06:32'), 2 * 86400 + 23 * 3600 + 6 * 60 + 32));
  test('parseEtime garbage', () => eq(L.parseEtime('abc'), null));

  // ---- filterArgs ----
  test('filterArgs drops plain claude', () => eq(L.filterArgs('claude'), []));
  test('filterArgs drops --resume and its id', () => eq(L.filterArgs('claude --resume 0b1c2d3e-4f50'), []));
  test('filterArgs drops initial prompt', () =>
    eq(L.filterArgs('claude /init Explain this repository to me'), []));
  test('filterArgs keeps permission and model flags', () =>
    eq(L.filterArgs('claude --dangerously-skip-permissions --model opus --permission-mode plan fix it'),
      ['--dangerously-skip-permissions', '--model', 'opus', '--permission-mode', 'plan']));
  test('filterArgs keeps --flag=value', () => eq(L.filterArgs('claude --model=haiku'), ['--model=haiku']));
  test('filterArgs ignores value-less --model', () => eq(L.filterArgs('claude --model --verbose'), ['--verbose']));
  test('filterArgs keeps --add-dir paths only', () =>
    eq(L.filterArgs('claude --add-dir /a ~/b ./c fix bug'), ['--add-dir', '/a', '~/b', './c']));
  test('filterArgs drops inline JSON settings (quoting is lost)', () =>
    eq(L.filterArgs('claude --settings {"a": 1} --settings={"b":2} --settings /p/s.json'), ['--settings', '/p/s.json']));
  test('filterArgs drops --continue and --session-id', () =>
    eq(L.filterArgs('claude -c --session-id abc --fork-session'), []));

  // ---- env helpers ----
  test('sessionGuidFromEnv', () => eq(L.sessionGuidFromEnv('w0t1p0:ABC-DEF'), 'ABC-DEF'));
  test('sessionGuidFromEnv null', () => eq(L.sessionGuidFromEnv(null), null));
  test('positionFromEnv', () => eq(L.positionFromEnv('w2t3p1:X'), { window: 2, tab: 3, pane: 1 }));

  // ---- isSameProcess ----
  test('isSameProcess matches when start times agree', () =>
    ok(L.isSameProcess({ startedAt: NOW - 3600e3 }, { etime: 3602 }, NOW)));
  test('isSameProcess rejects a reused pid', () =>
    ok(!L.isSameProcess({ startedAt: NOW - 5 * 86400e3 }, { etime: 120 }, NOW)));
  test('isSameProcess rejects a missing process', () => ok(!L.isSameProcess({ startedAt: NOW }, undefined, NOW)));
  test('isSameProcess rejects a session file from before this boot', () =>
    ok(!L.isSameProcess({ startedAt: NOW - 100e3 }, { etime: 60 }, NOW, NOW - 90e3)));
  test('isSameProcess rejects start times 400s apart', () =>
    ok(!L.isSameProcess({ startedAt: NOW - 400e3 }, { etime: 60 }, NOW)));

  // ---- buildSnapshot ----
  const layout = { windows: [
    { id: 900, tabs: [ { sessions: [{ id: 'G-C', tty: '/dev/ttys009', name: 'c', profile: 'P' }] } ] },
    { id: 600, tabs: [
      { sessions: [{ id: 'G-A', tty: '/dev/ttys000', name: 'a (claude)', profile: 'Solarized Dark' }] },
      { sessions: [{ id: 'G-PLAIN', tty: '/dev/ttys002', name: 'zsh', profile: 'P' }] },
      { sessions: [{ id: 'G-B', tty: '/dev/ttys001', name: 'b', profile: 'P' }] },
    ] },
  ] };
  const file = (pid, sessionId, cwd, extra) => ({ pid, data: Object.assign({ pid, sessionId, cwd, startedAt: NOW - 1000e3, kind: 'interactive', name: 'n' + pid }, extra || {}) });
  const proc = (pid, tty, args, extra) => Object.assign({ pid, pgid: pid, tpgid: pid, etime: 1000, tty, args, itermSessionId: null }, extra || {});
  const files = [
    file(10, 'S-A', '/w/a'),
    file(11, 'S-B', '/w/b'),
    file(12, 'S-C', '/w/c'),
    file(13, 'S-BG', '/w/bg', { kind: 'bg' }),
    file(14, 'S-STALE', '/w/stale', { startedAt: NOW - 9 * 86400e3 }),
    file(15, 'S-TERMINAL', '/w/t'),
  ];
  const procs = {
    10: proc(10, 'ttys000', 'claude --resume S-OLD --model opus'),
    11: proc(11, 'ttys001', 'claude'),
    12: proc(12, 'ttys009', 'claude --dangerously-skip-permissions'),
    13: proc(13, '??', 'claude bg-spare'),
    14: proc(14, 'ttys003', 'vim'),
    15: proc(15, 'ttys020', 'claude'),
  };
  const snap = L.buildSnapshot({ sessionFiles: files, procs, layout, nowMs: NOW });

  test('buildSnapshot keeps live interactive sessions; iTerm2 first, unknown terminals last', () =>
    eq(snap.entries.map(e => [e.sessionId, e.terminal]),
      [['S-A', 'iterm'], ['S-B', 'iterm'], ['S-C', 'iterm'], ['S-TERMINAL', 'other']]));
  test('buildSnapshot orders windows by id and numbers tabs densely', () =>
    eq(snap.entries.map(e => [e.window, e.tab]), [[0, 0], [0, 1], [1, 0], [0, 0]]));
  test('buildSnapshot records cwd, profile, iTerm GUID and filtered args', () => {
    const a = snap.entries[0];
    eq([a.cwd, a.profile, a.itermSessionId, a.args, a.title], ['/w/a', 'Solarized Dark', 'G-A', ['--model', 'opus'], 'a (claude)']);
  });
  test('buildSnapshot layoutSource', () => eq(snap.layoutSource, 'iterm'));

  test('buildSnapshot prefers the foreground claude in a tab', () => {
    const s = L.buildSnapshot({
      sessionFiles: [file(20, 'S-OUTER', '/w/x'), file(21, 'S-INNER', '/w/x')],
      procs: { 20: proc(20, 'ttys000', 'claude', { tpgid: 21 }), 21: proc(21, 'ttys000', 'claude', { pgid: 21, tpgid: 21, etime: 1100 }) },
      layout, nowMs: NOW,
    });
    eq(s.entries.map(e => e.sessionId), ['S-INNER']);
  });

  test('buildSnapshot falls back to ITERM_SESSION_ID without layout', () => {
    const s = L.buildSnapshot({
      sessionFiles: [file(30, 'S-1', '/w/1'), file(31, 'S-2', '/w/2'), file(32, 'S-3', '/w/3')],
      procs: {
        30: proc(30, 'ttys000', 'claude', { itermSessionId: 'w0t2p0:G1' }),
        31: proc(31, 'ttys001', 'claude', { itermSessionId: 'w0t0p0:G2' }),
        32: proc(32, 'ttys002', 'claude'), // not in iTerm2
      },
      layout: null, nowMs: NOW,
    });
    eq(s.entries.map(e => [e.sessionId, e.terminal, e.window, e.tab, e.itermSessionId || null]),
      [['S-2', 'iterm', 0, 0, 'G2'], ['S-1', 'iterm', 0, 1, 'G1'], ['S-3', 'other', 0, 0, null]]);
    eq(s.layoutSource, 'environment');
  });

  test('buildSnapshot does not put a claude with an inherited ITERM_SESSION_ID on a non-iTerm tty into that tab', () => {
    const s = L.buildSnapshot({
      sessionFiles: [file(50, 'S-REAL', '/w/a'), file(51, 'S-TMUX', '/w/t')],
      procs: {
        50: proc(50, 'ttys000', 'claude', { itermSessionId: 'w0t0p0:G-A', etime: 1010 }),
        51: proc(51, 'ttys050', 'claude', { itermSessionId: 'w0t0p0:G-A' }),
      },
      layout, nowMs: NOW,
    });
    eq(s.entries.map(e => [e.sessionId, e.terminal]), [['S-REAL', 'iterm'], ['S-TMUX', 'other']]);
  });

  test('buildSnapshot finds a session by GUID when tty is unknown', () => {
    const s = L.buildSnapshot({
      sessionFiles: [file(40, 'S-X', '/w/x')],
      procs: { 40: proc(40, '??', 'claude', { itermSessionId: 'w0t0p0:G-B' }) },
      layout, nowMs: NOW,
    });
    eq(s.entries.map(e => e.itermSessionId), ['G-B']);
  });

  // ---- signature / decideSave ----
  const reordered = JSON.parse(JSON.stringify(layout));
  reordered.windows.reverse(); // z-order change when the user switches windows
  const snap2 = L.buildSnapshot({ sessionFiles: files, procs, layout: reordered, nowMs: NOW + 30e3 });
  test('signature ignores window z-order and titles', () => {
    snap2.entries[0].title = 'renamed';
    eq(L.snapshotSignature(snap2), L.snapshotSignature(snap));
  });

  const empty = { entries: [] };
  test('decideSave never records an empty state', () => eq(L.decideSave({ newest: snap, snap: empty, mode: 'manual' }).action, 'skip-empty'));
  test('decideSave touches when unchanged and keeps savedAt', () => {
    const d = L.decideSave({ newest: snap, snap: snap2, mode: 'auto' });
    eq([d.action, d.snapshot.savedAt, d.snapshot.lastSeenAt], ['touch', snap.savedAt, snap2.lastSeenAt]);
  });
  test('decideSave touch keeps saved entries (profiles, titles)', () => {
    const d = L.decideSave({ newest: snap, snap: snap2, mode: 'auto' });
    eq(d.snapshot.entries, snap.entries);
  });
  test('decideSave ignores a pending state from before this boot', () => {
    const fewerP = Object.assign({}, snap2, { entries: snap2.entries.slice(0, 1), savedAt: new Date(NOW - 60e3).toISOString() });
    const d = L.decideSave({ newest: snap, pending: fewerP, snap: Object.assign({}, fewerP), mode: 'auto', nowMs: NOW, bootMs: NOW - 30e3 });
    eq(d.action, 'pending');
  });
  test('decideSave ignores a stale pending state', () => {
    const fewerP = Object.assign({}, snap2, { entries: snap2.entries.slice(0, 1), savedAt: new Date(NOW - 3600e3).toISOString() });
    eq(L.decideSave({ newest: snap, pending: fewerP, snap: fewerP, mode: 'auto', nowMs: NOW, bootMs: NOW - 86400e3 }).action, 'pending');
  });
  test('decideSave commits a fresh pending state', () => {
    const fewerP = Object.assign({}, snap2, { entries: snap2.entries.slice(0, 1), savedAt: new Date(NOW - 30e3).toISOString() });
    eq(L.decideSave({ newest: snap, pending: fewerP, snap: fewerP, mode: 'auto', nowMs: NOW, bootMs: NOW - 86400e3 }).action, 'commit');
  });
  const fewer = Object.assign({}, snap2, { entries: snap2.entries.slice(0, 1) });
  test('decideSave auto: first sight of a change is only pending', () =>
    eq(L.decideSave({ newest: snap, pending: null, snap: fewer, mode: 'auto' }).action, 'pending'));
  test('decideSave auto: second sight commits with first-seen time', () => {
    const pending = Object.assign({}, fewer, { savedAt: 'FIRST' });
    const d = L.decideSave({ newest: snap, pending, snap: fewer, mode: 'auto' });
    eq([d.action, d.snapshot.savedAt], ['commit', 'FIRST']);
  });
  test('decideSave auto: a different pending state does not commit', () =>
    eq(L.decideSave({ newest: snap, pending: snap2, snap: fewer, mode: 'auto' }).action, 'pending'));
  test('decideSave manual commits immediately', () =>
    eq(L.decideSave({ newest: snap, pending: null, snap: fewer, mode: 'manual' }).action, 'commit'));
  test('decideSave commits first snapshot ever after confirmation', () =>
    eq(L.decideSave({ newest: null, pending: snap, snap: snap2, mode: 'auto' }).action, 'commit'));

  // ---- selectSnapshot ----
  const H = (t, seen, ids) => ({ savedAt: t, lastSeenAt: seen || t, entries: (ids || ['X']).map(sessionId => ({ sessionId })) });
  const boot = Date.parse('2026-11-28T08:00:00Z');
  const h = [
    H('2026-11-20T10:00:00Z', null, ['OLD']),
    H('2026-11-27T10:00:00Z', '2026-11-28T07:59:00Z', ['A', 'B', 'C']),  // open when the Mac went down
    H('2026-11-28T09:00:00Z', '2026-11-28T11:00:00Z', ['N']),            // started after boot
  ];
  test('after a reboot: last pre-boot snapshot', () =>
    eq(L.selectSnapshot(h, { bootMs: boot, liveSessionIds: new Set(['N']) }).index, 1));
  test('after a reboot with nothing saved since: last pre-boot snapshot', () =>
    eq(L.selectSnapshot(h.slice(0, 2), { bootMs: boot, liveSessionIds: new Set() }).index, 1));
  test('retry after partial restore (newest has only live sessions): pre-boot snapshot', () => {
    const hh = h.slice(0, 2).concat([H('2026-11-28T09:00:00Z', '2026-11-28T09:01:00Z', ['A', 'C'])]);
    eq(L.selectSnapshot(hh, { bootMs: boot, liveSessionIds: new Set(['A', 'C']) }).index, 1);
  });
  test('iTerm2 crashed days after boot: newest snapshot', () => {
    const oldBoot = Date.parse('2026-11-01T00:00:00Z');
    eq(L.selectSnapshot(h, { bootMs: oldBoot, liveSessionIds: new Set() }).index, 2);
  });
  test('crash after boot when newest was confirmed this boot: newest', () =>
    eq(L.selectSnapshot(h, { bootMs: boot, liveSessionIds: new Set() }).index, 2));
  test('crash with a pre-boot snapshot touched after boot: newest', () => {
    const hh = [H('2026-11-27T10:00:00Z', '2026-11-28T10:00:00Z', ['A', 'B'])];
    eq(L.selectSnapshot(hh, { bootMs: boot, liveSessionIds: new Set(['A']) }).index, 0);
  });
  test('selectSnapshot without boot time: newest', () => eq(L.selectSnapshot(h, {}).index, 2));
  test('selectSnapshot --latest', () => eq(L.selectSnapshot(h, { bootMs: boot, latest: true }).index, 2));
  test('selectSnapshot --snapshot is 1-based', () => eq(L.selectSnapshot(h, { index: 1 }).index, 0));
  test('selectSnapshot --snapshot out of range', () => eq(L.selectSnapshot(h, { index: 9 }), null));
  test('selectSnapshot empty history', () => eq(L.selectSnapshot([], {}), null));

  // ---- historyToPrune ----
  test('historyToPrune keeps newest N and the last pre-boot one', () => {
    const names = ['a', 'b', 'c', 'd', 'e'];
    const t = [1, 2, 3, 10, 11];
    eq(L.historyToPrune(names, t, 5, 2), ['a', 'b']);
  });
  test('historyToPrune under limit removes nothing', () => eq(L.historyToPrune(['a', 'b'], [1, 2], 5, 50), []));

  // ---- buildCommand ----
  test('buildCommand resumes with quoting', () =>
    eq(L.buildCommand({ cwd: '/w/My Dir', sessionId: 'S-1', args: ['--model', 'opus'] }, 'claude', true),
      "cd -- '/w/My Dir' && claude --resume S-1 --model opus"));
  test('buildCommand starts fresh without transcript', () =>
    eq(L.buildCommand({ cwd: '/w', sessionId: 'S-1', args: [] }, 'claude', false), 'cd -- /w && claude'));

  // ---- planRestore ----
  const liveLayout = { windows: [
    { id: 1, tabs: [
      { sessions: [{ id: 'G-A', tty: '/dev/ttys000' }] },
      { sessions: [{ id: 'G-B', tty: '/dev/ttys001' }] },
    ] },
  ] };
  const base = { claudeCmd: 'claude', dirExists: d => d !== '/gone', transcriptExists: e => e.sessionId !== 'S-NEW' };
  const entry = (w, t, sid, guid, cwd) => ({ window: w, tab: t, pane: 0, sessionId: sid, itermSessionId: guid, cwd: cwd || '/w/' + sid, args: [], profile: null });
  const s3 = { entries: [
    entry(0, 0, 'S-A', 'G-A'), entry(0, 1, 'S-B', 'G-B'), entry(0, 2, 'S-NEW', 'G-X'),
    entry(1, 0, 'S-C', 'G-C'), entry(1, 1, 'S-D', 'G-D'),
    entry(2, 0, 'S-RUN', 'G-R'), entry(2, 1, 'S-GONE', 'G-Y', '/gone'),
  ] };

  test('planRestore reuses idle matching tabs and groups the rest', () => {
    const p = L.planRestore(s3, { sessionIds: new Set(['S-RUN']), layout: liveLayout, idleTtys: new Set(['/dev/ttys000']) }, base);
    eq(p.skipped.map(s => [s.entry.sessionId, s.reason]), [['S-RUN', 'already running'], ['S-GONE', 'directory no longer exists']]);
    eq(p.actions.map(a => [a.entry.sessionId, a.kind, a.windowId || a.group || a.itermSessionId || null]), [
      ['S-A', 'reuse', 'G-A'],
      ['S-B', 'tab', 1],          // its tab is busy, so a new tab in the same live window
      ['S-NEW', 'tab', 1],
      ['S-C', 'new-window', 'iterm|iterm|1'],
      ['S-D', 'group-tab', 'iterm|iterm|1'],
    ]);
    ok(p.actions.every(a => a.target === 'iterm'), 'all into iTerm2');
    eq(p.actions.find(a => a.entry.sessionId === 'S-NEW').command, 'cd -- /w/S-NEW && claude');
    eq(p.actions.find(a => a.entry.sessionId === 'S-A').command, 'cd -- /w/S-A && claude --resume S-A');
  });

  test('planRestore --no-reuse opens new windows only', () => {
    const p = L.planRestore(s3, { sessionIds: new Set(), layout: liveLayout, idleTtys: new Set(['/dev/ttys000', '/dev/ttys001']) },
      Object.assign({ noReuse: true }, base));
    ok(p.actions.every(a => a.kind === 'new-window' || a.kind === 'group-tab'), 'no reuse');
    eq(p.actions.filter(a => a.kind === 'new-window').length, 3);
  });

  test('planRestore with no live layout opens new windows', () => {
    const p = L.planRestore(s3, { sessionIds: new Set(), layout: null, idleTtys: new Set() }, base);
    eq(p.actions[0].kind, 'new-window');
  });

  test('planRestore puts the caller tab last', () => {
    const p = L.planRestore(s3, { sessionIds: new Set(), layout: liveLayout, idleTtys: new Set(['/dev/ttys000', '/dev/ttys001']) },
      Object.assign({ callerGuid: 'G-A' }, base));
    eq(p.actions[p.actions.length - 1].itermSessionId, 'G-A');
  });

  test('planRestore skips duplicate session ids', () => {
    const p = L.planRestore({ entries: [entry(0, 0, 'S-A', 'G-1'), entry(0, 1, 'S-A', 'G-2')] },
      { sessionIds: new Set(), layout: null, idleTtys: new Set() }, base);
    eq([p.actions.length, p.skipped[0].reason], [1, 'duplicate in snapshot']);
  });

  test('planRestore is idempotent when everything runs', () => {
    const p = L.planRestore(s3, { sessionIds: new Set(s3.entries.map(e => e.sessionId)), layout: liveLayout, idleTtys: new Set() }, base);
    eq(p.actions.length, 0);
  });

  // ---- several terminals ----
  const layouts = {
    iterm: { windows: [{ id: 5, tabs: [{ sessions: [{ id: 'G-I', tty: '/dev/ttys001', name: 'i', profile: 'P' }] }] }] },
    terminal: { windows: [
      { id: 77, tabs: [{ tty: '/dev/ttys010' }, { tty: '/dev/ttys011' }] },
      { id: 40, tabs: [{ tty: '/dev/ttys012' }] },
    ] },
    tmux: { panes: [
      { socket: '/tmp/tmux-501/default', session: 'work', windowIndex: 1, windowName: 'api', paneIndex: 0, paneId: '%3', tty: '/dev/ttys020' },
      { socket: '/tmp/tmux-501/default', session: 'work', windowIndex: 1, windowName: 'api', paneIndex: 1, paneId: '%4', tty: '/dev/ttys021' },
      { socket: '/tmp/tmux-501/default', session: 'work', windowIndex: 3, windowName: 'web', paneIndex: 0, paneId: '%7', tty: '/dev/ttys022' },
    ] },
  };
  const multi = L.buildSnapshot({
    sessionFiles: [file(60, 'S-I', '/w/i'), file(61, 'S-T1', '/w/t1'), file(62, 'S-T2', '/w/t2'), file(63, 'S-X1', '/w/x1'),
      file(64, 'S-X2', '/w/x2'), file(65, 'S-X3', '/w/x3'), file(66, 'S-WARP', '/w/warp'), file(67, 'S-INNER', '/w/in')],
    procs: {
      60: proc(60, 'ttys001', 'claude'),
      61: proc(61, 'ttys011', 'claude --model opus'),
      62: proc(62, 'ttys012', 'claude'),
      63: proc(63, 'ttys020', 'claude', { itermSessionId: 'w0t0p0:G-I' }), // tmux inside iTerm2
      64: proc(64, 'ttys021', 'claude'),
      65: proc(65, 'ttys022', 'claude'),
      66: proc(66, 'ttys030', 'claude', { env: { TERM_PROGRAM: 'WarpTerminal' } }),
      67: proc(67, 'ttys031', 'claude', { env: { TERM_PROGRAM: 'vscode', __CFBundleIdentifier: 'com.todesktop.230313mzl4w4u92' } }),
    },
    layouts, nowMs: NOW,
  });
  const byId = id => multi.entries.find(e => e.sessionId === id);
  test('multi: every session is classified by the tty it runs on', () =>
    eq(multi.entries.map(e => [e.sessionId, e.terminal]), [['S-I', 'iterm'], ['S-T2', 'terminal'], ['S-T1', 'terminal'],
      ['S-X1', 'tmux'], ['S-X2', 'tmux'], ['S-X3', 'tmux'], ['S-WARP', 'other'], ['S-INNER', 'other']]));
  test('multi: Terminal windows are ordered by id and numbered per terminal', () =>
    eq([byId('S-T2').window, byId('S-T2').tab, byId('S-T1').window, byId('S-T1').tab], [0, 0, 1, 0]));
  test('multi: tmux keeps session, window and pane', () => {
    eq(byId('S-X2').tmux, { socket: '/tmp/tmux-501/default', session: 'work', windowIndex: 1, windowName: 'api', paneIndex: 1 });
    eq([byId('S-X1').tab, byId('S-X2').tab, byId('S-X3').tab, byId('S-X2').pane], [0, 0, 1, 1]);
  });
  test('multi: a claude in tmux inside iTerm2 belongs to tmux, not the iTerm2 tab', () => eq(byId('S-X1').itermSessionId, undefined));
  test('multi: other terminals are named', () => eq([byId('S-WARP').app, byId('S-INNER').app], ['Warp', 'Cursor']));
  test('multi: flags kept for Terminal sessions', () => eq(byId('S-T1').args, ['--model', 'opus']));
  test('signature: 2.0 snapshots (no terminal field) match new iTerm2 entries', () => {
    const old = { entries: [{ window: 0, tab: 0, pane: 0, sessionId: 'S', cwd: '/w', args: [] }] };
    const neu = { entries: [{ terminal: 'iterm', window: 0, tab: 0, pane: 0, sessionId: 'S', cwd: '/w', args: [] }] };
    eq(L.snapshotSignature(old), L.snapshotSignature(neu));
  });

  test('appLabelFromEnv', () => eq([
    L.appLabelFromEnv({ TERM_PROGRAM: 'ghostty' }), L.appLabelFromEnv({ KITTY_WINDOW_ID: '1' }),
    L.appLabelFromEnv({ __CFBundleIdentifier: 'com.mitchellh.ghostty' }), L.appLabelFromEnv({ TERM_PROGRAM: 'Odd' }),
    L.appLabelFromEnv({}), L.appLabelFromEnv({ TERM_PROGRAM: 'iTerm.app', KITTY_WINDOW_ID: '3' })], ['Ghostty', 'kitty', 'Ghostty', 'Odd', null, 'kitty']));
  test('normalizeTarget', () => eq(['iTerm2', 'Terminal.app', 'tmux', 'kitty', 'warp', null].map(L.normalizeTarget), ['iterm', 'terminal', 'tmux', 'kitty', null, null]));
  test('pickFallback: override, then caller terminal, then iTerm2 if installed', () => eq([
    L.pickFallback({ override: 'terminal', callerTermProgram: 'iTerm.app', itermInstalled: true }),
    L.pickFallback({ override: 'tmux', callerTermProgram: 'Apple_Terminal', itermInstalled: true }),
    L.pickFallback({ callerTermProgram: 'WarpTerminal', itermInstalled: true }),
    L.pickFallback({ callerTermProgram: 'WarpTerminal', itermInstalled: false }),
  ], ['terminal', 'terminal', 'iterm', 'terminal']));
  test('entryMatches name, folder, tmux session; case-insensitive', () => eq([
    L.entryMatches({ name: 'API refactor', cwd: '/w' }, 'api'), L.entryMatches({ cwd: '/w/shop' }, 'SHOP'),
    L.entryMatches({ cwd: '/w', tmux: { session: 'work' } }, 'work'), L.entryMatches({ cwd: '/w', sessionId: 'x' }, 'nope'),
  ], [true, true, true, false]));

  // ---- planRestore across terminals ----
  const mliveLayouts = {
    iterm: { windows: [{ id: 5, tabs: [{ sessions: [{ id: 'G-I', tty: '/dev/ttys001' }] }] }] },
    terminal: { windows: [{ id: 90, tabs: [{ tty: '/dev/ttys040' }, { tty: '/dev/ttys041' }] }] },
    tmux: { panes: [{ socket: '/tmp/tmux-501/default', session: 'work', windowIndex: 1, paneIndex: 0, paneId: '%1', tty: '/dev/ttys050' }] },
  };
  const mlive = { sessionIds: new Set(), layouts: mliveLayouts,
    idleTtys: new Set(['/dev/ttys001', '/dev/ttys040', '/dev/ttys041', '/dev/ttys050']),
    cwdOfTty: { '/dev/ttys040': '/w/elsewhere', '/dev/ttys041': '/w/t2' } };
  const mopts = Object.assign({ fallback: 'terminal' }, base);
  const mp = L.planRestore(multi, mlive, mopts);
  const act = id => mp.actions.find(a => a.entry.sessionId === id);
  test('plan: iTerm2 entry reuses its idle tab', () => eq([act('S-I').target, act('S-I').kind], ['iterm', 'reuse']));
  test('plan: Terminal entry reuses the idle tab in its folder', () => eq([act('S-T2').kind, act('S-T2').tty], ['reuse', '/dev/ttys041']));
  test('plan: Terminal entry without a matching tab opens a window', () => eq([act('S-T1').target, act('S-T1').kind], ['terminal', 'new-window']));
  test('plan: tmux pane reused, sibling pane split, new window in the live session', () => eq(
    ['S-X1', 'S-X2', 'S-X3'].map(id => act(id).kind), ['reuse', 'tmux-split', 'tmux-window']));
  test('plan: the sibling pane splits next to the reused pane', () => eq(act('S-X2').splitFrom, '%1'));
  test('plan: other terminals go to the fallback, grouped in one window', () => eq(
    ['S-WARP', 'S-INNER'].map(id => [act(id).target, act(id).kind]), [['terminal', 'new-window'], ['terminal', 'group-tab']]));
  test('plan: tmux session is recreated when the server has none', () => {
    const p = L.planRestore(multi, Object.assign({}, mlive, { layouts: { iterm: null, terminal: null, tmux: null } }), mopts);
    const k = id => p.actions.find(a => a.entry.sessionId === id);
    eq(['S-X1', 'S-X2', 'S-X3'].map(id => k(id).kind), ['tmux-session', 'tmux-split', 'tmux-window']);
    eq([k('S-X1').session, k('S-X1').socket], ['work', '/tmp/tmux-501/default']);
  });
  test('plan --into tmux: everything into tmux sessions named after the source', () => {
    const p = L.planRestore(multi, mlive, Object.assign({ into: 'tmux' }, mopts));
    ok(p.actions.every(a => a.target === 'tmux'), 'all tmux');
    const k = id => p.actions.find(a => a.entry.sessionId === id);
    eq([k('S-I').session, k('S-I').kind, k('S-T2').session, k('S-WARP').session, k('S-INNER').kind],
      ['claude-iterm-1', 'tmux-session', 'claude-terminal-1', 'claude-other-1', 'tmux-window']);
    eq(k('S-X1').kind, 'reuse'); // still its own pane
  });
  test('plan --into iterm: no Terminal reuse, a new iTerm2 window per saved window', () => {
    const p = L.planRestore(multi, mlive, Object.assign({ into: 'iterm' }, mopts));
    const k = id => p.actions.find(a => a.entry.sessionId === id);
    eq([k('S-T2').target, k('S-T2').kind, k('S-T1').kind, k('S-X1').kind], ['iterm', 'new-window', 'new-window', 'new-window']);
  });
  test('plan --match filters', () => {
    const p = L.planRestore(multi, mlive, Object.assign({ match: 'x' }, mopts));
    eq(p.actions.map(a => a.entry.sessionId), ['S-X1', 'S-X2', 'S-X3']);
    eq(p.skipped.filter(s => s.reason === 'does not match --match').length, 5);
  });
  test('plan: caller Terminal tab goes last', () => {
    const p = L.planRestore(multi, mlive, Object.assign({ callerTty: '/dev/ttys041' }, mopts));
    eq(p.actions[p.actions.length - 1].entry.sessionId, 'S-T2');
  });
  test('plan: old 2.0 entries are iTerm2 entries', () => {
    const p = L.planRestore({ entries: [entry(0, 0, 'S-A', 'G-A')] },
      { sessionIds: new Set(), layout: liveLayout, idleTtys: new Set(['/dev/ttys000']) }, base);
    eq([p.actions[0].target, p.actions[0].kind], ['iterm', 'reuse']);
  });

  // ---- tmux and lsof helpers ----
  test('parseTmuxPanes', () => eq(L.parseTmuxPanes('/dev/ttys004\twork\t1\tapi\t0\t%3\nbad line\n', '/s'),
    [{ socket: '/s', tty: '/dev/ttys004', session: 'work', windowIndex: 1, windowName: 'api', paneIndex: 0, paneId: '%3' }]));
  test('tmuxSocketArgs', () => eq([
    L.tmuxSocketArgs('/tmp/tmux-501/default', '501', '/tmp'), L.tmuxSocketArgs('/private/tmp/tmux-501/work', '501', '/tmp'),
    L.tmuxSocketArgs('/Users/a/.tmux.sock', '501', '/tmp'), L.tmuxSocketArgs(null, '501', '/tmp'),
  ], [[], ['-L', 'work'], ['-S', '/Users/a/.tmux.sock'], []]));
  test('tmuxSessionFor', () => eq([L.tmuxSessionFor({ terminal: 'tmux', tmux: { session: 'w' }, window: 0 }),
    L.tmuxSessionFor({ window: 1 })], ['w', 'claude-iterm-2']));
  test('shellPidsByTty keeps the newest shell', () => eq(L.shellPidsByTty(
    'ttys040 100 login\nttys040 101 -zsh\nttys040 150 bash\nttys041 200 /usr/local/bin/claude\n?? 1 launchd\n'), { '/dev/ttys040': 150 }));
  test('parseLsofCwd', () => eq(L.parseLsofCwd('p101\nfcwd\nn/w/my dir\np150\nfcwd\nn/w/b\n'), { 101: '/w/my dir', 150: '/w/b' }));

  test('plan --exclude leaves out matches', () => {
    const p = L.planRestore(multi, mlive, Object.assign({ exclude: 'x' }, mopts));
    eq(p.actions.map(a => a.entry.sessionId).sort(), ['S-I', 'S-INNER', 'S-T1', 'S-T2', 'S-WARP']);
    eq(p.skipped.filter(s => s.reason === 'excluded by --exclude').length, 3);
  });
  test('completionScript for each shell lists the commands', () => {
    for (const sh of ['zsh', 'bash', 'fish']) ok(/install-hook/.test(L.completionScript(sh)) && /into/.test(L.completionScript(sh)), sh);
    eq(L.completionScript('tcsh'), null);
  });

  // ---- Ghostty (and folder-matched terminals with panes) ----
  const ghLayouts = { ghostty: { windows: [
    { id: 'tab-group-b', tabs: [{ panes: [{ id: 'T3', tty: '/dev/ttys072', cwd: '/w/g3' }] }] },
    { id: 'tab-group-a', tabs: [{ panes: [{ id: 'T1', tty: '/dev/ttys070', cwd: '/w/g1' }, { id: 'T2', tty: '/dev/ttys071', cwd: '/w/g2' }] }] },
  ] } };
  const gh = L.buildSnapshot({
    sessionFiles: [file(90, 'S-G1', '/w/g1'), file(91, 'S-G2', '/w/g2'), file(92, 'S-G3', '/w/g3')],
    procs: { 90: proc(90, 'ttys070', 'claude'), 91: proc(91, 'ttys071', 'claude'), 92: proc(92, 'ttys072', 'claude') },
    layouts: ghLayouts, nowMs: NOW,
  });
  test('ghostty: sessions by tty, windows sorted by id, split panes kept', () =>
    eq(gh.entries.map(e => [e.sessionId, e.terminal, e.window, e.tab, e.pane]),
      [['S-G1', 'ghostty', 0, 0, 0], ['S-G2', 'ghostty', 0, 0, 1], ['S-G3', 'ghostty', 1, 0, 0]]));
  test('ghostty: reuse the idle terminal in the session folder (cwd from Ghostty itself)', () => {
    const live = { sessionIds: new Set(), idleTtys: new Set(['/dev/ttys080']),
      layouts: { ghostty: { windows: [{ id: 'W', tabs: [{ panes: [{ id: 'X', tty: '/dev/ttys080', cwd: '/w/g3' }] }] }] } } };
    const p = L.planRestore(gh, live, base);
    eq(p.actions.map(a => [a.entry.sessionId, a.target, a.kind]),
      [['S-G3', 'ghostty', 'reuse'], ['S-G1', 'ghostty', 'new-window'], ['S-G2', 'ghostty', 'group-tab']]);
  });
  test('ghostty: other-terminal entries from Ghostty go to Ghostty only when it can be scripted', () => {
    const snapO = { entries: [{ terminal: 'other', app: 'Ghostty', window: 0, tab: 0, pane: 0, sessionId: 'S-O', cwd: '/w/o', args: [] }] };
    const live0 = { sessionIds: new Set(), idleTtys: new Set(), layouts: {} };
    eq(L.planRestore(snapO, live0, Object.assign({ fallback: 'iterm', nativeApps: new Set(['ghostty']) }, base)).actions[0].target, 'ghostty');
    eq(L.planRestore(snapO, live0, Object.assign({ fallback: 'iterm', nativeApps: new Set() }, base)).actions[0].target, 'iterm');
  });
  test('pickFallback: from inside Ghostty, Ghostty', () => eq([
    L.pickFallback({ callerTermProgram: 'ghostty', itermInstalled: true, nativeApps: new Set(['ghostty']) }),
    L.pickFallback({ callerTermProgram: 'ghostty', itermInstalled: true, nativeApps: new Set() }),
    L.pickFallback({ override: 'ghostty', itermInstalled: true, nativeApps: new Set() }),
  ], ['ghostty', 'iterm', 'iterm']));
  test('versionAtLeast', () => eq([L.versionAtLeast('1.4.0', '1.3'), L.versionAtLeast('1.2.9', '1.3'), L.versionAtLeast('1.10', '1.3'), L.versionAtLeast('0', '1.3')],
    [true, false, true, false]));
  test('panesOf: Terminal tabs have one tty', () => eq(L.panesOf({ tty: '/dev/x' }), [{ tty: '/dev/x' }]));

  // ---- WezTerm ----
  test('parseWeztermList groups panes into windows and tabs, decodes cwd', () => {
    const l = L.parseWeztermList(JSON.stringify([
      { window_id: 1, tab_id: 1, pane_id: 1, tty_name: '/dev/ttys005', cwd: 'file:///w/my%20dir' },
      { window_id: 1, tab_id: 2, pane_id: 2, tty_name: '/dev/ttys007', cwd: 'file://host.local/w/b' },
      { window_id: 1, tab_id: 2, pane_id: 3, tty_name: '/dev/ttys008', cwd: '' },
      { window_id: 0, tab_id: 0, pane_id: 0, tty_name: '/dev/ttys006', cwd: 'file:///Users/a' },
    ]));
    eq(l, { windows: [
      { id: 1, tabs: [{ id: 1, panes: [{ id: 1, tty: '/dev/ttys005', cwd: '/w/my dir' }] },
        { id: 2, panes: [{ id: 2, tty: '/dev/ttys007', cwd: '/w/b' }, { id: 3, tty: '/dev/ttys008', cwd: null }] }] },
      { id: 0, tabs: [{ id: 0, panes: [{ id: 0, tty: '/dev/ttys006', cwd: '/Users/a' }] }] }] });
    eq(L.parseWeztermList('not json'), null);
  });
  test('wezterm: sessions classified, windows sorted by numeric id, reuse by folder', () => {
    const wl = L.parseWeztermList(JSON.stringify([
      { window_id: 3, tab_id: 5, pane_id: 9, tty_name: '/dev/ttys090', cwd: 'file:///w/z' },
      { window_id: 1, tab_id: 1, pane_id: 1, tty_name: '/dev/ttys091', cwd: 'file:///w/y' },
    ]));
    const sn = L.buildSnapshot({ sessionFiles: [file(95, 'S-Z', '/w/z'), file(96, 'S-Y', '/w/y')],
      procs: { 95: proc(95, 'ttys090', 'claude'), 96: proc(96, 'ttys091', 'claude') }, layouts: { wezterm: wl }, nowMs: NOW });
    eq(sn.entries.map(e => [e.sessionId, e.terminal, e.window]), [['S-Y', 'wezterm', 0], ['S-Z', 'wezterm', 1]]);
    const p = L.planRestore(sn, { sessionIds: new Set(), idleTtys: new Set(['/dev/ttys099']),
      layouts: { wezterm: L.parseWeztermList(JSON.stringify([{ window_id: 7, tab_id: 1, pane_id: 4, tty_name: '/dev/ttys099', cwd: 'file:///w/z' }])) } }, base);
    eq(p.actions.map(a => [a.entry.sessionId, a.kind, a.paneId || null]), [['S-Z', 'reuse', 4], ['S-Y', 'new-window', null]]);
  });

  // ---- kitty ----
  test('kittySession: one OS window per group, a tab per session', () => eq(L.kittySession([
    [{ title: 'api', cwd: '/w/my dir', command: 'cd -- /w && claude --resume A' }],
    [{ title: 'web\nx', cwd: '/w/b', command: 'claude' }],
  ], '/bin/zsh'), [
    '# Written by claude-resurrect',
    'new_tab api', "launch --cwd '/w/my dir' /bin/zsh -i -l -c 'cd -- /w && claude --resume A; exec /bin/zsh -i -l'",
    'new_os_window',
    'new_tab web x', "launch --cwd /w/b /bin/zsh -i -l -c 'claude; exec /bin/zsh -i -l'",
  ].join('\n') + '\n'));
  test('kitty: sessions from kitty go to kitty when installed, grouped in one window', () => {
    const k = { entries: ['K1', 'K2'].map((id, i) => ({ terminal: 'other', app: 'kitty', window: 0, tab: i, pane: 0, sessionId: id, cwd: '/w', args: [] })) };
    const p = L.planRestore(k, { sessionIds: new Set(), idleTtys: new Set(), layouts: {} }, Object.assign({ nativeApps: new Set(['kitty']) }, base));
    eq(p.actions.map(a => [a.target, a.kind]), [['kitty', 'new-window'], ['kitty', 'group-tab']]);
  });

  // ---- GNU screen ----
  const scr = L.buildSnapshot({
    sessionFiles: [file(80, 'S-S1', '/w/s1'), file(81, 'S-S2', '/w/s2'), file(82, 'S-S3', '/w/s3')],
    procs: {
      80: proc(80, 'ttys060', 'claude', { env: { STY: '4242.work', WINDOW: '0' } }),
      81: proc(81, 'ttys061', 'claude', { env: { STY: '4242.work', WINDOW: '3' } }),
      82: proc(82, 'ttys062', 'claude', { env: { STY: '777.ttys004.host', WINDOW: '1' } }),
    },
    layouts: {}, nowMs: NOW,
  });
  test('screen: sessions found by STY and WINDOW', () => eq(scr.entries.map(e => [e.sessionId, e.terminal, e.screen.session, e.screen.window, e.window, e.tab]),
    [['S-S3', 'screen', 'ttys004.host', 1, 0, 0], ['S-S1', 'screen', 'work', 0, 1, 0], ['S-S2', 'screen', 'work', 3, 1, 1]]));
  test('screen: plan creates the session once, then windows; live sessions get windows', () => {
    const p = L.planRestore(scr, { sessionIds: new Set(), idleTtys: new Set(), layouts: { screen: { sessions: ['work'] } } }, base);
    eq(p.actions.map(a => [a.entry.sessionId, a.target, a.kind, a.session]), [
      ['S-S3', 'screen', 'screen-session', 'ttys004.host'], ['S-S1', 'screen', 'screen-window', 'work'], ['S-S2', 'screen', 'screen-window', 'work']]);
  });
  test('screen: --into screen names sessions after the source', () => {
    const p = L.planRestore({ entries: [entry(0, 0, 'S-A', 'G-A')] }, { sessionIds: new Set(), idleTtys: new Set(), layouts: {} },
      Object.assign({ into: 'screen' }, base));
    eq([p.actions[0].kind, p.actions[0].session], ['screen-session', 'claude-iterm-1']);
  });
  test('parseScreenLs', () => eq(L.parseScreenLs('There are screens on:\n\t4242.work\t(Detached)\n\t777.ttys004.host\t(Attached)\n2 Sockets in /tmp/uscreens/S-a.\n'),
    ['work', 'ttys004.host']));
  test('shellWrap keeps a shell open afterwards', () => eq(L.shellWrap('cd /w && claude', '/bin/zsh'),
    ['/bin/zsh', '-i', '-l', '-c', 'cd /w && claude; exec /bin/zsh -i -l']));

  // ---- reminder hook ----
  test('hookSnippet is delimited and calls remind --ask', () => {
    const h = L.hookSnippet('/u/bin/claude-resurrect', 'zsh');
    ok(h.startsWith('# >>> claude-resurrect >>>') && h.trim().endsWith('# <<< claude-resurrect <<<'), h);
    ok(h.includes("/u/bin/claude-resurrect remind --ask") && h.includes('reminded-boot') && h.includes('[ -t 0 ]'), h);
  });
  test('withoutHook removes exactly the snippet', () => {
    const rc = 'export A=1\n\n' + L.hookSnippet('/x', 'zsh') + 'alias b=c\n';
    eq(L.withoutHook(rc), 'export A=1\n\nalias b=c\n');
    eq(L.withoutHook('plain\n'), 'plain\n');
  });
  test('sessionsToRemind: pre-boot sessions not running', () => {
    const hb = [H('2026-11-27T10:00:00Z', null, ['A', 'B', 'C'])];
    eq(L.sessionsToRemind(hb, { boot, sessionIds: new Set(['B']) }).map(e => e.sessionId), ['A', 'C']);
  });
  test('sessionsToRemind: nothing when no reboot happened since the snapshot', () => {
    const hb = [H('2026-11-28T09:00:00Z', null, ['A'])];
    eq(L.sessionsToRemind(hb, { boot, sessionIds: new Set() }), []);
  });

  // ---- parseArgs ----
  const spec = { flags: { '--dry-run': 'dryRun', '-n': 'dryRun', '--latest': 'latest' }, values: { '--snapshot': 'snapshot', '-s': 'snapshot' } };
  test('parseArgs flags and values', () =>
    eq(L.parseArgs(['-n', '--snapshot', '3', '--latest'], spec), { opts: { dryRun: true, snapshot: '3', latest: true } }));
  test('parseArgs --value=x form', () => eq(L.parseArgs(['--snapshot=2'], spec), { opts: { snapshot: '2' } }));
  test('parseArgs rejects a typo instead of ignoring it', () => eq(L.parseArgs(['--dryrun'], spec), { error: 'unknown option: --dryrun' }));
  test('parseArgs rejects a missing value', () => eq(L.parseArgs(['--snapshot'], spec), { error: '--snapshot needs a value' }));
  test('parseArgs rejects a flag where a value belongs', () => eq(L.parseArgs(['-s', '--latest'], spec), { error: '-s needs a value' }));
  test('parseArgs rejects =value on a plain flag', () => eq(L.parseArgs(['--latest=1'], spec), { error: 'unknown option: --latest=1' }));
  test('parseArgs rejects stray words', () => eq(L.parseArgs(['now'], spec), { error: 'unknown option: now' }));
  test('parseArgs empty', () => eq(L.parseArgs([], spec), { opts: {} }));

  // ---- parsers ----
  test('parsePsLines', () => {
    const p = L.parsePsLines('4242 4242 4242 05-00:19:15 ttys000  claude --resume abcd\n  5151 5151 5151       03:30 ttys003  claude\n');
    eq([p['4242'].tty, p['4242'].etime, p['4242'].args, p['5151'].args], ['ttys000', 5 * 86400 + 19 * 60 + 15, 'claude --resume abcd', 'claude']);
  });
  test('parsePsLines handles args-free lines', () => eq(Object.keys(L.parsePsLines('12 12 0 00:01 ??\n')), ['12']));
  test('parseEnvLines', () =>
    eq(L.parseEnvLines('6060 claude TERM=x ITERM_SESSION_ID=w0t1p0:9F1C2A7E-3B4D HOME=/u\n 22 zsh PATH=/bin\n'),
      { 6060: { ITERM_SESSION_ID: 'w0t1p0:9F1C2A7E-3B4D' } }));
  test('parseEnvLines several names; the environment (last match) wins over arguments', () =>
    eq(L.parseEnvLines('7 claude TMUX=fake TERM_PROGRAM=WarpTerminal TMUX=/tmp/tmux-501/default,99,0\n', ['TMUX', 'TERM_PROGRAM', 'X']),
      { 7: { TMUX: '/tmp/tmux-501/default,99,0', TERM_PROGRAM: 'WarpTerminal' } }));
  test('idleTtysFromPs', () => {
    const idle = L.idleTtysFromPs([
      'ttys000 100 -zsh', 'ttys000 101 /usr/local/bin/claude',
      'ttys001 200 -zsh',
      'ttys002 300 /bin/zsh', 'ttys002 301 /usr/bin/osascript',
      '?? 1 launchd',
    ].join('\n'), 301);
    eq([...idle].sort(), ['/dev/ttys001', '/dev/ttys002']);
  });
  test('bootTimeFromSysctl', () =>
    eq(L.bootTimeFromSysctl('{ sec = 1795300000, usec = 12 } Mon Nov 23 01:00:00 2026'), 1795300000000));
  test('historyFileName is sortable and safe', () =>
    eq(L.historyFileName('2026-11-28T12:00:05.123Z'), '2026-11-28T12-00-05Z.json'));

  const summary = `${results.pass} passed, ${results.fail} failed`;
  const text = results.failures.map(f => 'FAIL ' + f).concat([summary]).join('\n') + '\n';
  $.NSFileHandle.fileHandleWithStandardOutput.writeData($(text).dataUsingEncoding($.NSUTF8StringEncoding));
  $.exit(results.fail ? 1 : 0);
}
