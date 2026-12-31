# Findings

What we learned by trying things, mostly about how Claude Code behaves on Windows. Much of it is not documented and may change, so check the version named in each heading.

## What issue #37 found (Claude Code 2.1.358, Windows)

The real `claude.exe` in its own config folder, against a stand-in API. The question was whether the `uuid` of the transcript's last `assistant` entry can tell two results of one session apart. It can.

- In 17 finished turns, that entry was already there when the list first said `done`, and its id was the same 8 seconds later. Those were plain replies, turns that ran a command and turns with a subagent.
- A failed turn also leaves an `assistant` entry, marked `isApiErrorMessage`, with a new id each time. In 1 of 8 failures the list said `failed` about 0.2 seconds before the entry was there.
- The id stayed the same when a failed or interrupted session was stopped and resumed without a message, and when Claude's background service was stopped and the session attached to again.
- A session interrupted with Escape while it ran a command stayed `state: working`, with `status: idle`, also after it was stopped and resumed. One try.

## What the tech debt experiments found (Claude Code 2.1.358, Windows)

The real `claude.exe` in its own config folder, against a stand-in API that answers almost at once. One try each, unless it says otherwise.

- A new session had a `status` within half a second, in four tries.
- When the process of a working session was ended from outside, it stayed `state: working` without a `status` for about 10 seconds. Then Claude started it again and it finished. What a shutdown of Windows does was not tried.
- When the process of a waiting session was ended, Claude started it again after about 10 seconds. It was then listed as `working` for about 0.2 seconds before it was waiting again. A real API may make that longer.
- A failed session is `state: failed`, `status: idle`. Stopping it leaves `failed` and removes `status`.
- A normal terminal session with a question has `status: waiting` and `waitingFor: input needed`, as background ones do, but no `state` or `id`. In its first moment it has no `status` either.
- Resuming a running background session in a normal terminal as well did not list it twice.
- The transcript's last `assistant` entry kept its id when the session was attached to, stopped and resumed without a message, and changed with a new reply. The file's time also changes when a session is stopped or resumed, so it does not tell whether there is a new reply.
- The last write after `claude stop` came within 0.1 seconds.
- A stopped session whose transcript was deleted by hand stayed listed. Attaching to it began an empty conversation and **sent the prompt it was started with again**. Claude's own cleanup was not seen: making the transcript 60 days old and running `claude -p` did not remove it.

## What alerts found (Windows 11, Electron 45)

- Windows accepts notifications from the app without an installer or a Start menu shortcut, as long as it calls `setAppUserModelId`. Windows reported them as enabled and kept them in its notification history.
- Electron's `show` event only means that Windows took the notification, not that it appeared on screen. Clicking a real one while the app was minimized did reach the app and bring its window forward.
- In the demo, type `ask` in a session's terminal and press Enter. About 3 seconds later that session needs you, which leaves time to minimize the window. The notification can then take 10 seconds more, because a minimized app reads the list less often. This works once per session.

## What issue #11 found (Claude Code 2.1.358, Windows)

- Only a session with a running process has a `status` and a `pid`. One that was waiting when its process ended stays `state: blocked` without them.
- A starting session looks the same, but only briefly: in one try it had a `status` about 2 seconds after it was first listed.
- When a waiting session's process was ended from outside, Claude started it again within about 11 seconds.
- Claude's documentation says a waiting session stays listed as waiting after a shutdown, and that Claude may end the process of one left unattached for an hour. It says one that was working is listed as failed after a shutdown. None of this was tried.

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
- A packaged app needs only `lib` and `prebuilds/win32-x64` from node-pty, unpacked from the archive. All window tests passed that way.
- When an app makes a notification, Electron creates or rewrites the Start menu entry with its program name, even if the notification is never shown. A packaged test build took over the entry `agent-manager` that way, so `e2e/packaged.mjs` runs the tests with an empty home folder.
- Electron finds `%APPDATA%` through `USERPROFILE`, so a test can isolate the app with an empty home folder. `AppData\Roaming` must exist in it, or the app fails to start.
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

- electron-vite sets `NODE_ENV=production` for the app, which every program it starts would inherit. It also sets `ELECTRON_EXEC_PATH`, which makes another electron-vite project run this project's Electron. npm puts `node_modules/.bin` of this project and of every folder above it first on PATH, and describes the project in `npm_` variables. If the user chose no editor, it sets `EDITOR` to Notepad. `src/main/environment.ts` removes all of these at startup.
- Only VS Code was tested for real. Cursor, Windsurf and VS Code Insiders are listed too, but were not installed here.

## What trying archive commands found (Claude Code 2.1.358, Windows)

- `claude rm <id>` takes a stopped session off the list and keeps its conversation. A second `rm` fails with "No session matching".
- `claude --bg --resume <session-id>` brings it back with the same ids, but running and `state: blocked`, so it would show under Needs you. It must run in the session's own folder.
- Stopping it again at once gives `state: stopped` and loses its name. The original state, such as `done`, is not brought back.
- Resuming a conversation that does not exist does not fail. It makes an empty session with that id.
- After a session that had finished was resumed and stopped again, `claude agents` said exactly the same about it as before. Even `startedAt`, which changes while it runs, was the old one again.
- Its transcript was written to every time, also when it was resumed without a message. Restarting Claude's background service did not touch it. A session that never got a message has no transcript.

## What missing names found (Claude Code 2.1.358, Windows)

- A session started without a prompt gets its title in the transcript during the first reply, as an `ai-title` line. In the one session looked at, `claude agents` had a `name` only from the second message. The app uses the title until then.
- The later name can be worded slightly differently from the title.
- A session that never got a message has neither, nor a transcript, so it stays "Untitled session".

## What the details strip found (Claude Code on Windows, 2026-12-30)

- Lines in a session's transcript have a `gitBranch`, and replies have the model's id in `message.model`. After `git checkout -b` inside a session, the lines that followed had the new branch.
- `gitBranch` was `HEAD` in some transcripts. The app takes it as no branch.
- Messages that Claude Code writes itself, such as errors, have `<synthetic>` as their model.
- Two listed sessions had no transcript at all, so nothing is known about their branch or model.
