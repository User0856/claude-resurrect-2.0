# Contributing

Thanks for helping raise more sessions from the dead.

## Layout

| Path | What it is |
|---|---|
| `bin/claude-resurrect` | The whole tool: one JavaScript for Automation (JXA) script |
| `install.sh`, `uninstall.sh` | One-line installer and uninstaller |
| `tests/unit.js` | Unit tests for the pure logic (no iTerm2 needed) |
| `tests/integration.sh` | Drives real iTerm2 windows with `tests/fixtures/fake-claude` |
| `tests/e2e-real-claude.sh` | Same idea with 5 real Claude Code sessions |
| `assets/src/make_art.py` | Generates the README artwork from pixel grids |

Inside `bin/claude-resurrect`, the pure functions at the top (`buildSnapshot`, `decideSave`, `selectSnapshot`, `planRestore`, ...) take plain data and are what the unit tests cover. Everything that touches the system (files, `ps`, iTerm2) is below them.

## Before sending a pull request

```sh
tests/run.sh                 # must pass; CI runs this on macOS
tests/run.sh --integration   # if you touched saving or restoring
```

If you changed the artwork generator, run `python3 assets/src/make_art.py` and commit the regenerated SVGs.

## Adding a terminal

Finding Claude Code sessions (`~/.claude/sessions/*.json` plus `ps`) works for any terminal. A new terminal needs two things:

1. **Read the layout:** which tab or pane each session's terminal device (tty) belongs to, in window and tab order.
2. **Restore:** type a command into an existing tab, or open a tab in a given folder and run a command.

Please open an issue first to agree on the shape, since this is where the code will grow from one terminal to several.

## Style

- No runtime dependencies beyond what ships with macOS.
- Keep user-facing output short and in plain English.
- Never type into a tab unless it is idle at a shell prompt.
