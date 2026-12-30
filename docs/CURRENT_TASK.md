# Current task

**Phase:** 6. Polish

**Now:** archiving sessions is built, checked and reviewed on `feat/archive`, with no pull request yet. The behaviour is in `docs/DECISIONS.md`.

**Next:** the user picks the next item from phase 6: alerts, the new badge, the side panel, the installer or CI.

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
- In a folder Claude does not trust yet, `--bg` fails and asks the user to run `claude` there once. The app offers to show Claude's trust prompt.
- Stopping a finished session leaves `state: done` and removes `status`. A session that is just starting also has no `status`. `Session.live` in the app covers this.
- `claude attach` resumes a session that is not running, so Resume is the same command as opening a terminal.
- Shift+Enter must be sent as Escape then Enter for Claude to add a new line.
- Electron cannot run as a console program on Windows, so the demo's stand-in terminal uses Node.
- node-pty queues a resize or kill made before a program's first output, and errors from that queue crash the app. Its `kill()` also ends the old process id 5 seconds later. `src/main/terminal.ts` works around both, so check them when updating node-pty.
- Closing a console within about 40 ms of its first output makes the app freeze later, when it quits. That output is only Windows starting the console. The app waits 500 ms before closing one, and waits for closed terminals before it quits. `e2e/quit.test.mjs` tries this, but the freeze was never certain, so one pass proves little.

## What phase 5 found (Claude Code 2.1.358, Windows)

- Subagents started by other subagents are in the same folder. Their `.meta.json` has `parentAgentId`.
- `finished` is missing while a subagent works and `true` when it ends. One interrupted by stopping the session may never get it, so the app also checks that the session is running and the transcript changed in the last 15 minutes.
- While a subagent waits for permission, the session reports `state: blocked` and `waitingFor: permission prompt`, and the transcript is silent. The app then ignores the 15 minutes.
- The final report is a call to a tool named `SubagentHandback`.

## What the trust step found (Claude Code 2.1.358, Windows)

- Trusting a folder covers plain folders inside it, including new ones, but not Git repositories inside it. Those need their own trust.
- `claude "/exit"` in an untrusted folder shows the trust prompt, with No selected. It ends by itself after either answer, so the app then simply tries to start the session again.
- In the home folder `--bg` always fails, with "Workspace not trusted. The home directory is trusted one session at a time". Trust there is never recorded, so the app shows that error and does not offer the prompt.
- The app offers the prompt only when the `--bg` error says "Workspace not trusted. Run `claude` in … accept the trust prompt". If that wording changes, it shows the plain error instead.

## What the IDE step found

- electron-vite sets `NODE_ENV=production` for the app, which every program it starts would inherit. `src/main/environment.ts` removes it at startup.
- Only VS Code was tested for real. Cursor, Windsurf and VS Code Insiders are listed too, but were not installed here.

## What trying archive commands found (Claude Code 2.1.358, Windows)

- `claude rm <id>` takes a stopped session off the list and keeps its conversation. A second `rm` fails with "No session matching".
- `claude --bg --resume <session-id>` brings it back with the same ids, but running and `state: blocked`, so it would show under Needs you. It must run in the session's own folder.
- Stopping it again at once gives `state: stopped` and loses its name. The original state, such as `done`, is not brought back.
- Resuming a conversation that does not exist does not fail. It makes an empty session with that id.

## What missing names found (Claude Code 2.1.358, Windows)

- A session started without a prompt gets its title in the transcript during the first reply, as an `ai-title` line. In the one session looked at, `claude agents` had a `name` only from the second message. The app uses the title until then.
- The later name can be worded slightly differently from the title.
- A session that never got a message has neither, nor a transcript, so it stays "Untitled session".

## Known problems in archiving

Found by reviews on 2026-12-29 and not fixed yet.

- **The archive list can be lost.** `load` in `src/main/archive.ts` treats every error as an empty list. If `archive.json` exists but cannot be read when the app starts, such as while another program has it locked, the next archive or restore overwrites it. Reproduced with a simulated lock: three archived sessions became only the new one. Fix this before merging: only a missing file should count as empty, and a list that could not be read must not be overwritten.
- **Double-clicking Restore can restore two sessions.** The row disappears at once, so the second click lands on the next row's button in `src/renderer/src/Archived.tsx`. Confirmed from the code, not yet tried in a window. Disabling every Restore button for about half a second after a click would stop it.
- **A resumed session can stay archived.** It returns to the board only if a read sees it running. One that is resumed and stopped again while the app is closed is missed. Rare.
- **Archive can show when Stop should.** If a session is stopped in the app and resumed elsewhere while still open in the app, Archive is refused with "stop it first". Closing and opening it again brings Stop back.

## Known problems with open sessions

Found on 2026-12-30 while testing the review skill on the phase 4 code. Still in the app, not fixed yet.

- **Typing can restart a session that just ended.** When a terminal ends, Resume or Reconnect takes focus (`autoFocus` in `src/renderer/src/SessionView.tsx`), so the next Space or Enter presses it, and what follows is typed into the session. Seen in a browser copy of the phase 4 page.
- **Opening a waiting session after a restart resumes it without asking.** `isLive` in `src/main/parse.ts` counts `blocked` without a `status` as running. Claude's documentation says that is how such a session is listed after a shutdown. Not seen for real yet.
- **Sessions inherit this project's tools.** `npm start` puts this project's `node_modules/.bin` first on PATH, and `src/main/environment.ts` removes only the `NODE_ENV` variables. A command such as `tsc` in a session started for another project may run this project's copy. That the app passes it on is proven. Whether it reaches commands inside a session is not.

## Still to check

- Whether a session that was resumed from the app keeps running after its view is closed. Only sessions that were already running have been checked.
- What failed sessions report. Stopped ones report `state: stopped` and no `status`.
- What a normal terminal session reports while waiting for input.

## Requirements from the spike review

The spike has these problems, left unfixed on purpose. The real app must not.

Board: done in phase 3 (links open in the browser, and a missing `claude` or lone `.cmd` shim shows a message).

Terminals: done in phase 4 (Shift+Enter, resizing after exit, reconnecting, reloading the page).
