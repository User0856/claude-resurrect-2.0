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
    'historyFileName', 'parseArgs'];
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

  test('buildSnapshot keeps only live interactive iTerm sessions', () =>
    eq(snap.entries.map(e => e.sessionId), ['S-A', 'S-B', 'S-C']));
  test('buildSnapshot orders windows by id and numbers tabs densely', () =>
    eq(snap.entries.map(e => [e.window, e.tab]), [[0, 0], [0, 1], [1, 0]]));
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
    eq(s.entries.map(e => [e.sessionId, e.window, e.tab, e.itermSessionId]), [['S-2', 0, 0, 'G2'], ['S-1', 0, 1, 'G1']]);
    eq(s.layoutSource, 'environment');
  });

  test('buildSnapshot ignores a claude with an inherited ITERM_SESSION_ID on a non-iTerm tty (tmux)', () => {
    const s = L.buildSnapshot({
      sessionFiles: [file(50, 'S-REAL', '/w/a'), file(51, 'S-TMUX', '/w/t')],
      procs: {
        50: proc(50, 'ttys000', 'claude', { itermSessionId: 'w0t0p0:G-A', etime: 1010 }),
        51: proc(51, 'ttys050', 'claude', { itermSessionId: 'w0t0p0:G-A' }),
      },
      layout, nowMs: NOW,
    });
    eq(s.entries.map(e => e.sessionId), ['S-REAL']);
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
      ['S-C', 'new-window', 1],
      ['S-D', 'group-tab', 1],
    ]);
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
    eq(L.parseEnvLines('6060 claude TERM=x ITERM_SESSION_ID=w0t1p0:9F1C2A7E-3B4D HOME=/u\n 22 zsh PATH=/bin\n'), { 6060: 'w0t1p0:9F1C2A7E-3B4D' }));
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
