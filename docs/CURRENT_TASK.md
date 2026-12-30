# Current task

**Phase:** 5. Subagents (not started)

**Now:** phase 4 is built and checked against real sessions: open a card's terminal, New session, Stop and Resume. It has been through a debate review, with the findings fixed.

**Next:** show subagents under their supervisor session.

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

## What phase 4 found (Claude Code 2.1.358, Windows)

- `claude --bg` works without a prompt. The session waits as `state: blocked`, `status: idle`, named after its id until it gets a prompt.
- In a folder Claude does not trust yet, `--bg` fails and asks the user to run `claude` there once. The app shows that message.
- Stopping a finished session leaves `state: done` and removes `status`. A session that is just starting also has no `status`. `Session.live` in the app covers this.
- `claude attach` resumes a session that is not running, so Resume is the same command as opening a terminal.
- Shift+Enter must be sent as Escape then Enter for Claude to add a new line.
- Electron cannot run as a console program on Windows, so the demo's stand-in terminal uses Node.
- node-pty queues a resize or kill made before a program's first output, and errors from that queue crash the app. Its `kill()` also ends the old process id 5 seconds later. `src/main/terminal.ts` works around both, so check them when updating node-pty.
- Closing a console within about 40 ms of its first output makes the app freeze later, when it quits. That output is only Windows starting the console. The app waits 500 ms before closing one, and waits for closed terminals before it quits. `e2e/quit.test.mjs` tries this, but the freeze was never certain, so one pass proves little.

## Still to check

- What failed sessions report. Stopped ones report `state: stopped` and no `status`.
- What a normal terminal session reports while waiting for input.
- Whether subagents that start their own subagents appear in the same folder.

## Requirements from the spike review

The spike has these problems, left unfixed on purpose. The real app must not.

Board: done in phase 3 (links open in the browser, and a missing `claude` or lone `.cmd` shim shows a message).

Terminals: done in phase 4 (Shift+Enter, resizing after exit, reconnecting, reloading the page).
