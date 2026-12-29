# agent-manager

Windows desktop app (Electron, TypeScript, React) that shows and controls Claude Code sessions.

## Start here

Read `docs/CURRENT_TASK.md` first, then `docs/ROADMAP.md`. Check `docs/DECISIONS.md` before changing direction.

## Keep the docs current

- `docs/CURRENT_TASK.md`: update when a task starts, finishes or gets blocked.
- `docs/ROADMAP.md`: tick items only once they are verified working.
- `docs/DECISIONS.md`: add an entry for any choice that would be costly to reverse.

## Rules

- This repo is public. Never commit photos, transcripts, session data, tokens or personal details.
- Reuse the Claude CLI (`claude agents --json --all`, `--bg`, `attach`, `logs`, `stop`) before building our own version.
- Session state never refers to board columns. Columns are one ordered config list that maps states to columns.
- The app opens no network ports. Keep Electron context isolation on, and expose only specific actions to the React side.
- Commit only when the user asks.
