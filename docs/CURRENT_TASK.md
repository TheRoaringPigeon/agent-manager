# Current task

**Phase:** 3. Read-only board (not started)

**Now:** phase 2 passed. The throwaway test is in `spikes/attach`.

**Next:** set up the real Electron + TypeScript + React app, then build the live board.

**Blocked on:** nothing.

## What phase 2 found (Claude Code 2.1.358, Windows)

- `claude attach` works inside Electron through node-pty and xterm.js: display, typing, replies and resizing. The session keeps running after the window closes.
- `claude agents --json --all` gives background sessions a `state` as well as a `status`:

| Situation | `state` | `status` | `waitingFor` |
|---|---|---|---|
| Working | `working` | `busy` | |
| Asked a question | `blocked` | `waiting` | `input needed` |
| Wants permission | `blocked` | `waiting` | `permission prompt` |
| Finished its turn | `done` | `idle` | |

- Sessions started in a normal terminal showed only `status` (`busy` or `idle`), with no `state` or short `id`.
- Subagents are in `~/.claude/projects/<project>/<session id>/subagents/`: `agent-<id>.jsonl` is the transcript, and `agent-<id>.meta.json` has the type, description, model and a `finished` flag. This is an internal format that may change, so keep the code that reads it in one place.
- npm did not run node-pty's install scripts, but its bundled Windows build loaded without them. Electron needed `node node_modules/electron/install.js` to download its program.

## Still to check

- What failed and stopped sessions report.
- What a normal terminal session reports while waiting for input.
- Whether subagents that start their own subagents appear in the same folder.

## Requirements from the spike review

The spike has these problems, left unfixed on purpose. The real app must not.

Board (phase 3):
- Links open in the default browser. The app window never navigates away or opens other pages.
- If `claude` is missing, or only a `.cmd` shim exists, show a clear message. Never fall back to a shell.

Terminals (phase 4):
- Shift+Enter adds a new line instead of sending.
- Resizing just after the terminal process exits must not throw.
- When `attach` exits, say so and offer to reconnect.
- Reloading the page must redraw or reattach the terminal.
