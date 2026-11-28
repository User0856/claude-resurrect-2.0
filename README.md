<p align="center">
  <img src="assets/banner.svg" alt="Claude Resurrect 2.0: a pixel-art necromancer raising a terminal window from its grave" width="100%">
</p>

<h1 align="center">Claude Resurrect 2.0</h1>

<p align="center">
  <b>Reboot your Mac without losing a single Claude Code session.</b><br>
  One command brings every session back to its tab, in the right folder, with its whole conversation.<br>
  iTerm2, Terminal.app, Ghostty, WezTerm, kitty, tmux and screen, plus a fallback for any other terminal.
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-supported-a855f7?style=for-the-badge&logo=apple&logoColor=white">
  <img alt="iTerm2" src="https://img.shields.io/badge/iTerm2-supported-a855f7?style=for-the-badge&logo=iterm2&logoColor=white">
  <img alt="Terminal.app" src="https://img.shields.io/badge/Terminal.app-supported-a855f7?style=for-the-badge&logo=apple&logoColor=white">
  <img alt="tmux" src="https://img.shields.io/badge/tmux-supported-a855f7?style=for-the-badge&logo=tmux&logoColor=white">
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude%20Code-sessions-d97757?style=for-the-badge">
</p>
<p align="center">
  <a href="https://github.com/User0856/claude-resurrect-2.0/actions/workflows/test.yml"><img alt="Tests" src="https://github.com/User0856/claude-resurrect-2.0/actions/workflows/test.yml/badge.svg"></a>
  <img alt="Version 2.2.0" src="https://img.shields.io/badge/version-2.2.0-6d28d9">
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-zero-6d28d9">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-6d28d9"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#after-a-reboot">Use</a> ·
  <a href="#supported-terminals">Terminals</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#faq">FAQ</a>
</p>

---

## Why this exists

iTerm2 is my favorite terminal. I keep a lot of Claude Code sessions open in it, one per tab, each in its own project, some running for days with a mountain of context behind them. But sometimes you just have to reboot, and every one of them is gone. Reopening them by hand means finding each folder and each session ID, tab after tab.

tmux users have had [tmux-resurrect](https://github.com/tmux-plugins/tmux-resurrect) for years. iTerm2 had nothing. There are already a few tools called claude-resurrect, but none of them did what I needed with iTerm2: after a full reboot, put every session back into *its own* tab and resume it. So I built my own and, with a nod to those that came first, called it 2.0.

## What it looks like

<p align="center">
  <img src="assets/demo.svg" alt="Terminal output: claude-resurrect resumes four Claude Code sessions in their original iTerm2 tabs and skips one that is already running" width="100%">
</p>

- **Same tabs.** When your terminal restores its tabs after a reboot, each Claude session comes back in *its* tab. Otherwise they open in new tabs, in the same order and windows.
- **iTerm2, Terminal.app and tmux.** tmux sessions are rebuilt with the same windows and split panes. Sessions from Warp, Ghostty, VS Code and other terminals are saved too and come back in iTerm2 or Terminal.app.
- **Full context.** It runs `claude --resume <session-id>`, so every conversation continues where it stopped.
- **Tab names too.** A session you named (`claude --name "api refactor"`) keeps its name.
- **Safe to repeat.** Sessions that are already running are skipped. Running it twice never duplicates anything.
- **Set and forget.** A tiny background agent saves your layout every 30 seconds. Nothing to remember before a reboot.
- **Zero dependencies.** One script in JavaScript for Automation, which ships with every Mac. No Node, Python, Homebrew or jq.
- **Local only.** Nothing leaves your machine.

## Install

Paste this into your terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/User0856/claude-resurrect-2.0/main/install.sh | bash
```

The installer:

1. puts the `claude-resurrect` command in `~/.local/bin`,
2. starts the autosave agent (a macOS LaunchAgent; it also starts at every login),
3. saves your open sessions right away, so you're covered from the first minute.

<details>
<summary>Prefer to read the script first, or install from a clone?</summary>

```sh
git clone https://github.com/User0856/claude-resurrect-2.0.git
cd claude-resurrect-2.0
less install.sh     # it's short
./install.sh
```

Options: `CLAUDE_RESURRECT_INTERVAL=60 ./install.sh` saves every minute instead of every 30 seconds. `PREFIX=/opt/tools ./install.sh` installs to `/opt/tools/bin` (pass the same `PREFIX` to `uninstall.sh`).
</details>

## After a reboot

Open your terminal and run:

```sh
claude-resurrect
```

Every session comes back. To preview first, without changing anything:

```sh
claude-resurrect --dry-run
```

### Get asked automatically

```sh
claude-resurrect install-hook
```

After that, the first terminal tab you open after a reboot shows something like this, and Enter brings everything back:

```text
claude-resurrect: 4 Claude Code session(s) from before the reboot are not running.
  iTerm2 window 1, tab 1: api refactor  (~/code/shop-api)
  ...
Restore them now? [Y/n]
```

It asks once per reboot, in one tab only. Other tabs open as fast as before: the check is a line of plain shell. `claude-resurrect uninstall-hook` removes it. Works with zsh, bash and fish.

### All commands

| Command | What it does |
|---|---|
| `claude-resurrect` | Restore your sessions (same as `claude-resurrect restore`) |
| `claude-resurrect --dry-run` | Show what would be restored, and the exact commands, without doing it |
| `claude-resurrect list` | Show saved snapshots and which one would be restored (`--json` for scripts) |
| `claude-resurrect --snapshot 3` | Restore snapshot #3 from `list` |
| `claude-resurrect --latest` | Restore the newest snapshot, whatever the default rule would pick |
| `claude-resurrect --match api` | Restore only sessions whose name, folder or tmux session contains "api" |
| `claude-resurrect --exclude scratch` | Restore everything except sessions whose name, folder or tmux session contains "scratch" |
| `claude-resurrect --into tmux` | Open every session in one app (`iterm`, `terminal`, `ghostty`, `wezterm`, `kitty`, `tmux` or `screen`), whatever it ran in |
| `claude-resurrect --no-reuse` | Always open new tabs instead of reusing restored ones |
| `claude-resurrect save` | Save the current layout right now |
| `claude-resurrect status` | Check the agent, each terminal and the newest snapshot |
| `claude-resurrect install-agent --interval 60` | Change how often it saves |
| `claude-resurrect uninstall-agent` | Stop autosaving (snapshots are kept) |
| `claude-resurrect install-hook` | After a reboot, the first new tab offers to restore ([details](#get-asked-automatically)) |
| `claude-resurrect uninstall-hook` | Remove that reminder |
| `claude-resurrect update` | Install the newest version from GitHub, keeping your settings |
| `claude-resurrect completion zsh` | Print tab completion for zsh, bash or fish ([how to install](#tab-completion)) |
| `claude-resurrect help` | Help |

### Tab completion

```sh
claude-resurrect completion zsh > "${fpath[1]}/_claude-resurrect"                     # zsh
claude-resurrect completion bash >> ~/.bash_profile                                     # bash
claude-resurrect completion fish > ~/.config/fish/completions/claude-resurrect.fish   # fish
```

## Supported terminals

| | Terminal | Status |
|---|---|---|
| <img alt="iTerm2" src="https://img.shields.io/badge/-iTerm2-a855f7?style=flat-square&logo=iterm2&logoColor=white"> | iTerm2 | **Supported**: same tab, same pane, same profile |
| <img alt="Terminal.app" src="https://img.shields.io/badge/-Terminal.app-a855f7?style=flat-square&logo=apple&logoColor=white"> | macOS Terminal | **Supported**: same tab |
| <img alt="Ghostty" src="https://img.shields.io/badge/-Ghostty-a855f7?style=flat-square&logo=ghostty&logoColor=white"> | Ghostty 1.3 or newer | **Supported**: same tab, same split pane |
| <img alt="WezTerm" src="https://img.shields.io/badge/-WezTerm-a855f7?style=flat-square&logo=wezterm&logoColor=white"> | WezTerm | **Supported**: same tab, same split pane |
| <img alt="kitty" src="https://img.shields.io/badge/-kitty-a855f7?style=flat-square"> | kitty | **Supported**: reopened in a new kitty window, one tab per session |
| <img alt="tmux" src="https://img.shields.io/badge/-tmux-a855f7?style=flat-square&logo=tmux&logoColor=white"> | tmux, inside any terminal | **Supported**: same pane, or the tmux session rebuilt |
| <img alt="screen" src="https://img.shields.io/badge/-GNU%20screen-a855f7?style=flat-square&logo=gnu&logoColor=white"> | GNU screen, inside any terminal | **Supported**: the screen session rebuilt with its windows |
| <img alt="Others" src="https://img.shields.io/badge/-Warp%20·%20VS%20Code%20·%20more-6d28d9?style=flat-square"> | Warp, VS Code, Cursor, Alacritty, Hyper, older Ghostty, ... | **Saved**, reopened in iTerm2 or Terminal.app |
| <img alt="Linux" src="https://img.shields.io/badge/-Linux-3b3450?style=flat-square&logo=linux&logoColor=white"> | Linux terminals | Exploring |

### How each one comes back

- **iTerm2** brings back its tabs after a reboot (Settings > General > Startup). Each session is typed into its own tab, found by iTerm2's session ID, with the same profile.
- **Terminal.app** reopens its windows after a restart, each tab in its last folder. Each session goes back into the idle tab in its folder. Missing ones open in new windows. To get new *tabs* instead, allow your terminal app under System Settings > Privacy & Security > Accessibility, because Terminal only opens tabs through its Cmd-T shortcut.
- **Ghostty** (1.3 or newer, which can be scripted) works like Terminal.app: each session goes back into the idle tab or split pane in its folder, and missing ones open in new windows and tabs. Run from inside Ghostty, `claude-resurrect` also opens sessions from other terminals there.
- **WezTerm** works the same way through `wezterm cli`: sessions go back into the idle tab or pane in their folder, otherwise into new WezTerm windows and tabs. WezTerm does not reopen tabs after a restart by itself, so usually you get new ones.
- **kitty** can only be scripted from outside when remote control is set up, so claude-resurrect doesn't rely on it: kitty sessions reopen together in a new kitty window, one tab each, from a kitty session file. No kitty configuration needed.
- **tmux** remembers the tmux session, window and pane. If the tmux server is still running (or [tmux-resurrect](https://github.com/tmux-plugins/tmux-resurrect) brought it back), sessions go into their own panes. After a reboot the tmux sessions are rebuilt in the background with the same windows and splits, and `claude-resurrect` prints the `tmux attach` command. Named servers (`tmux -L work`) work too.
- **GNU screen** sessions are recognized by screen's own variables. After a reboot the screen session is rebuilt in the background, one window per Claude session, and `claude-resurrect` prints the `screen -r` command. A screen session that is still running gets new windows.
- **Any other terminal** can't be scripted from outside, so its sessions are reopened in new tabs of iTerm2 or Terminal.app: the one you run `claude-resurrect` from, otherwise iTerm2 if it's installed. Pick one for good with `export CLAUDE_RESURRECT_TERMINAL=terminal` (or `iterm`).

A terminal that isn't running yet is started first, so the tabs it reopens on its own get reused.

Want native support for your terminal? [Open an issue](https://github.com/User0856/claude-resurrect-2.0/issues) or send a pull request. A new terminal only needs "read the tab layout" and "open a tab and run a command".

## What comes back, and what doesn't

Resuming gives you exactly what `claude --resume <id>` gives you: the full conversation and its context, in the folder the session ran in.

What was *running* inside a session at the moment of the reboot does not come back: an in-flight answer, background shells, subagents, and session-only scheduled tasks (`/loop`, crons). Tell Claude to pick up where it left off.

These launch flags are carried over: `--model`, `--permission-mode`, `--dangerously-skip-permissions`, `--allow-dangerously-skip-permissions`, `--add-dir`, `--agent`, `--settings`, `--fallback-model`, `--chrome`, `--no-chrome`, `--ide`, `--verbose`. An initial prompt is never re-sent.

## How it works

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2c1450', 'primaryTextColor': '#f3e8ff', 'primaryBorderColor': '#a855f7', 'lineColor': '#a855f7', 'edgeLabelBackground': '#1a0f2e', 'fontFamily': 'ui-monospace, Menlo, monospace'}}}%%
flowchart LR
    A["Claude Code writes<br/>~/.claude/sessions/PID.json"] --> B["Autosave agent<br/>every 30 s"]
    I["iTerm2 · Terminal · tmux<br/>tab and pane layout"] --> B
    B --> S[("Snapshots<br/>~/.local/state/claude-resurrect")]
    S -->|after a reboot| R["claude-resurrect"]
    R --> T["cd FOLDER && claude --resume ID<br/>typed into each tab"]
```

1. **Find the sessions.** Every running Claude Code session has a small file in `~/.claude/sessions/` with its session ID, folder and start time. Files left behind by dead processes are ignored, including ones whose process ID was reused after a reboot.
2. **Match them to tabs.** Each session's process is matched to its iTerm2 tab, Terminal tab or tmux pane by its terminal device. A Claude inside tmux is saved as tmux, not as the iTerm2 tab the tmux client runs in. A session in any other terminal is saved with that app's name.
3. **Save carefully.** A changed layout is only saved after it has been seen on two checks in a row, so a half-closed state caught during shutdown never replaces a good snapshot. An empty layout is never saved. The last 50 changes are kept.
4. **Pick the right snapshot.** After a reboot it restores the last snapshot from *before* the reboot. If instead sessions died during the current boot (a terminal crashed or was quit), it restores the newest one.
5. **Restore.** If the terminal brought a tab back and it sits at a shell prompt, the command is typed there. Otherwise it opens new tabs (or tmux windows and panes), grouped the way they were.

## FAQ

<details>
<summary><b>How do I restore all my Claude Code sessions after restarting my Mac?</b></summary>

Install once (see [Install](#install)). After any reboot, open your terminal and run `claude-resurrect`. Each session resumes with `claude --resume <id>` in its own tab and folder.
</details>

<details>
<summary><b>Do I need to run anything before rebooting?</b></summary>

No. The agent saves every 30 seconds, and a new session is saved after two checks in a row (under a minute). If you opened one in the last minute before rebooting, run `claude-resurrect save` to be sure it's included.
</details>

<details>
<summary><b>What if my terminal doesn't reopen my tabs after a reboot?</b></summary>

Then it opens new tabs, grouped into windows as before. To have iTerm2 bring tabs back itself, enable it under iTerm2 > Settings > General > Startup. Terminal.app does it when "Close windows when quitting an application" is off (System Settings > Desktop & Dock).
</details>

<details>
<summary><b>I use tmux. Do I still need tmux-resurrect?</b></summary>

No. Claude Resurrect rebuilds the tmux sessions that held Claude sessions, with the same windows and splits, and resumes each Claude in its pane. If you also use tmux-resurrect, run `claude-resurrect` after it has restored your sessions, and the Claude sessions go into the restored panes.
</details>

<details>
<summary><b>I use Warp, Ghostty or the VS Code terminal. Does it work?</b></summary>

Your sessions are saved, but those apps can't be scripted from outside, so they come back in new tabs of iTerm2 or Terminal.app. `claude-resurrect status` shows which one.
</details>

<details>
<summary><b>I use several sessions in the same folder. Does that work?</b></summary>

Yes. Each session is identified by its own session ID, not by folder.
</details>

<details>
<summary><b>Does it send anything anywhere?</b></summary>

No. It reads local files and process information, talks to iTerm2 and Terminal through macOS scripting and to tmux through its command line, and writes snapshots to `~/.local/state/claude-resurrect`. No network access at all.
</details>

<details>
<summary><b>Does it work with split panes?</b></summary>

Sessions in split panes are saved. In iTerm2 they go back into their own pane if iTerm2 kept it, otherwise each comes back as its own tab. tmux splits are rebuilt as splits.
</details>

<details>
<summary><b>Can I restore an older layout?</b></summary>

Yes: `claude-resurrect list`, then `claude-resurrect --snapshot <number>`.
</details>

## Troubleshooting

- **`claude-resurrect: command not found`**: `~/.local/bin` is not on your `PATH`. Add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` and open a new tab.
- **macOS asks whether `osascript` may control iTerm2, Terminal or Ghostty**: allow it. That's how the tool reads your tab layout and opens tabs. If you denied it, change it under System Settings > Privacy & Security > Automation. Restoring needs this permission; without it, saving falls back to a less exact tab order (iTerm2) or saves the sessions as "another terminal" (Terminal).
- **Terminal.app sessions open in windows instead of tabs**: Terminal opens tabs only through Cmd-T, which needs Accessibility permission for the app you run `claude-resurrect` from (System Settings > Privacy & Security > Accessibility).
- **wezterm is not found**: it's looked up inside WezTerm.app and in Homebrew. Set `CLAUDE_RESURRECT_WEZTERM=/path/to/wezterm` otherwise.
- **tmux is not found**: it's looked up in Homebrew, MacPorts and Nix locations. Set `CLAUDE_RESURRECT_TMUX=/path/to/tmux` otherwise.
- **Something looks off**: `claude-resurrect status` checks everything; the agent's log is `~/.local/state/claude-resurrect/agent.log`.
- **A session reopens without its conversation**: Claude Code had not saved a conversation for it yet (no message sent), so it starts fresh in the same folder.

## Uninstall

```sh
curl -fsSL https://raw.githubusercontent.com/User0856/claude-resurrect-2.0/main/uninstall.sh | bash
```

This removes the command and the agent and keeps your snapshots. To delete those too:

```sh
curl -fsSL https://raw.githubusercontent.com/User0856/claude-resurrect-2.0/main/uninstall.sh | bash -s -- --purge
```

## Development

```sh
tests/run.sh                  # unit tests and shell syntax
tests/run.sh --integration    # also: iTerm2, Terminal.app, Ghostty, WezTerm, kitty, tmux and screen end-to-end with a stand-in Claude (opens windows)
tests/e2e-real-claude.sh      # separately: 5 real Claude Code sessions (uses a little Haiku usage)
python3 assets/src/make_art.py  # regenerate the artwork
```

The whole tool is one file, [`bin/claude-resurrect`](bin/claude-resurrect). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE).

<sub>Claude Resurrect is a community project, not affiliated with or endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic. iTerm2 is a project by George Nachman. tmux is a project by Nicholas Marriott.</sub>
