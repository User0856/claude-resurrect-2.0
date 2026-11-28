# Contributing

Thanks for helping raise more sessions from the dead.

## Layout

| Path | What it is |
|---|---|
| `bin/claude-resurrect` | The whole tool: one JavaScript for Automation (JXA) script |
| `install.sh`, `uninstall.sh` | One-line installer and uninstaller |
| `tests/unit.js` | Unit tests for the pure logic (no terminal needed) |
| `tests/integration.sh` | Drives real iTerm2 windows with `tests/fixtures/fake-claude` |
| `tests/integration-terminals.sh` | Same for Terminal.app, a private tmux server and the fallback for other terminals |
| `tests/integration-apps.sh` | Same for Ghostty (and other installed apps); skips apps that are not installed |
| `tests/integration-screen.sh` | Same for GNU screen, with `tests/fixtures/fake-claude.c` compiled on the fly |

The Perl stand-in is enough for most tests. macOS hides the environment of Apple's own binaries (`/usr/bin/perl`, shells, `sleep`) from `ps -E`, though, so a test that depends on a session's environment variables needs the compiled one. Real Claude Code is not an Apple binary, so this only matters in tests.
| `tests/e2e-real-claude.sh` | Same idea with 5 real Claude Code sessions |
| `assets/src/make_art.py` | Generates the README artwork from pixel grids |

Inside `bin/claude-resurrect`, the pure functions at the top (`buildSnapshot`, `decideSave`, `selectSnapshot`, `planRestore`, ...) take plain data and are what the unit tests cover. Everything that touches the system (files, `ps`, iTerm2, Terminal, tmux) is below them.

## Before sending a pull request

```sh
tests/run.sh                 # must pass; CI runs this on macOS
tests/run.sh --integration   # if you touched saving or restoring
```

If you changed the artwork generator, run `python3 assets/src/make_art.py` and commit the regenerated SVGs.

## Adding a terminal

Finding Claude Code sessions (`~/.claude/sessions/*.json` plus `ps`) works for any terminal. A new terminal needs two things:

1. **Read the layout:** which tab or pane each session's terminal device (tty) belongs to, in window and tab order (see `readTerminalLayout` and `readTmuxLayout`).
2. **Restore:** type a command into an existing tab, or open a tab in a given folder and run a command (see `runTerminal` and `runTmux`).

Then add the terminal to `TERMINAL_ORDER`, teach `buildSnapshot` and `planRestore` its layout, and cover it in `tests/unit.js` and an integration test. Until a terminal has native support, its sessions are already saved as "another terminal" and reopened in iTerm2 or Terminal.app. Please open an issue first to agree on the shape.

## Style

- No runtime dependencies beyond what ships with macOS.
- Keep user-facing output short and in plain English.
- Never type into a tab unless it is idle at a shell prompt.
