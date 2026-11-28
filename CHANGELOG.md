# Changelog

## 2.2.1 (2026-11-28)

- `claude-resurrect update` prints a short summary instead of the installer's whole output on one line.

## 2.2.0 (2026-11-28)

- **Reminder after a reboot**: `claude-resurrect install-hook` adds a few lines to `~/.zshrc` (and `~/.bash_profile` or fish, if you use them). After a reboot, the first terminal tab you open lists the sessions that were open and asks whether to restore them. Later tabs stay quiet: the check is plain shell and only the first one runs claude-resurrect. `uninstall-hook` removes it; the installer adds it with `CLAUDE_RESURRECT_HOOK=1`.
- **Ghostty** 1.3 or newer: sessions are saved per window, tab and split pane through Ghostty's scripting support, go back into the idle tab in their folder, and missing ones open in new Ghostty windows and tabs. Sessions saved earlier as "another terminal: Ghostty" now reopen in Ghostty too.
- **WezTerm**: sessions are saved per window, tab and split pane through `wezterm cli`, go back into the idle tab in their folder, and missing ones open in new WezTerm windows and tabs. claude-resurrect never starts WezTerm's background mux server by accident (`--no-auto-start`).
- **kitty**: sessions are recognized by kitty's own `KITTY_WINDOW_ID` and reopen together in a new kitty window, one tab per session, from a kitty session file. No remote-control setup needed.
- **GNU screen**: sessions inside screen are saved with their screen session and window, and the screen session is rebuilt in the background after a reboot (`screen -r` to attach). `--into screen` works too.
- `--exclude TEXT` leaves sessions out, the opposite of `--match`.
- `list --json` prints the snapshots and which one would be restored, for scripts.
- `claude-resurrect completion zsh|bash|fish` prints tab completion.
- `claude-resurrect update` installs the newest version from GitHub and keeps your autosave interval and reminder.

## 2.1.0 (2026-11-28)

More terminals on macOS.

- **Terminal.app**: sessions are saved per window and tab. After a restart, Terminal reopens its tabs in their last folders, and each session is typed back into the idle tab in its folder. Missing ones open in new windows (or new tabs, if your terminal app has Accessibility permission).
- **tmux**: sessions are saved with their tmux session, window and pane, on any tmux server (default socket, `-L` and `-S`). Live panes are reused. After a reboot the tmux sessions are recreated in the background with the same windows and split panes, and `claude-resurrect` prints the `tmux attach` command. A Claude inside tmux inside iTerm2 is saved as tmux.
- **Any other terminal** (Warp, Ghostty, VS Code, Cursor, kitty, WezTerm, Alacritty, ...): sessions are saved too, labeled with the app they ran in, and reopened in iTerm2 or Terminal.app (the one you run `claude-resurrect` from, or `CLAUDE_RESURRECT_TERMINAL=iterm|terminal`).
- `--into iterm|terminal|tmux` opens every session in one app, whatever it ran in.
- `--match TEXT` restores only the sessions whose name, folder or tmux session contains TEXT.
- If a terminal the restore needs is not running, it is started first, and the tabs it reopens itself are reused.
- `status` reports each terminal separately.
- Snapshots from 2.0.0 keep working.

## 2.0.0 (2026-11-28)

First public release. ("2.0" is a nod to the earlier tools named claude-resurrect; there was no 1.x.)

- Autosave agent (macOS LaunchAgent) records which iTerm2 tab runs which Claude Code session, every 30 seconds.
- `claude-resurrect` resumes every session with `claude --resume <id>` in its own folder: in the same tab when iTerm2 restored it, otherwise in new tabs grouped by window, with the same profile.
- Picks the last snapshot from before the reboot, or the newest one after an iTerm2 crash; `list`, `--snapshot N` and `--latest` for manual choice.
- Skips sessions that are already running; safe to run repeatedly.
- Rejects unknown options, so a typo in `--dry-run` never turns into a real restore.
- Carries over selected launch flags (`--model`, `--permission-mode`, `--add-dir`, ...); never re-sends an initial prompt.
- One-line installer and uninstaller; no dependencies beyond macOS.
