# Changelog

## 2.0.0 (2026-11-28)

First public release. ("2.0" is a nod to the earlier tools named claude-resurrect; there was no 1.x.)

- Autosave agent (macOS LaunchAgent) records which iTerm2 tab runs which Claude Code session, every 30 seconds.
- `claude-resurrect` resumes every session with `claude --resume <id>` in its own folder: in the same tab when iTerm2 restored it, otherwise in new tabs grouped by window, with the same profile.
- Picks the last snapshot from before the reboot, or the newest one after an iTerm2 crash; `list`, `--snapshot N` and `--latest` for manual choice.
- Skips sessions that are already running; safe to run repeatedly.
- Rejects unknown options, so a typo in `--dry-run` never turns into a real restore.
- Carries over selected launch flags (`--model`, `--permission-mode`, `--add-dir`, ...); never re-sends an initial prompt.
- One-line installer and uninstaller; no dependencies beyond macOS.
