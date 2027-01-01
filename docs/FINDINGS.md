# Findings

What we learned by trying things, mostly about how Claude Code behaves on Windows. Much of it is not documented and may change, so check the version named in each heading.

## What starting with remote control found (Claude Code 2.1.358, Windows, 2027-01-01)

- `claude --bg --remote-control` starts a background session with Remote Control on. The documentation does not mention background sessions. `claude logs` shows `/remote-control is active` and an address on claude.ai.
- It was on again, by itself, after `claude stop` and `claude attach`.
- In a folder that is not trusted it is refused with the same words as plain `--bg`.
- `claude agents --json --all` does not say whether a session has it.

## What trying the updater found (electron-updater 6.8.11, Windows)

The packaged app was pointed at a local server, first with a harmless program in place of the installer. Then a renamed copy of the app was installed and updated itself from 0.1.0 to 0.1.1 with a real installer. On 2026-12-31 the installed 0.1.0 also updated itself to 0.2.0, the first published release, from GitHub.

- In the real update, the screen was empty for half a second before the installer's window and 1.5 seconds after it. That window showed for 12 seconds. The new version opened by itself, settings were kept, and a running `claude.exe` was not affected.

- GitHub release files can be downloaded in parts, but only one part for each request: several in one request gave error 501. The updater asks GitHub for one at a time, so an update should download only what changed. Not yet seen with our own releases.
- `quitAndInstall` closes the app even if the installer cannot be started. Calling `install` and quitting separately avoids that: a failed start is reported before `setImmediate` runs.
- If Windows refuses to start the installer, the updater tries again through `elevate.exe`. Without that file, the failure is reported.
- From the code, not tried: a download through Electron that stops making progress has no time limit of its own. Ours is a minute.
- A download with the wrong hash is refused, and its installer is not started. A server that never answers holds up the board for 5 seconds. Being offline, or a repo without a published release, does not hold it up noticeably.

## What settling the open issues found (Claude Code 2.1.358, Windows)

The real `claude.exe` in its own config folder, against a stand-in API.

- A session that starts in a normal terminal is listed for 0.5 to 0.8 seconds with neither `id`, `state` nor `status`. The app leaves it out until it has one.
- `state: working` with `status: idle` does not mean interrupted. A session is also listed that way for the whole time it waits for a wakeup it scheduled, which can be minutes, and for about 0.1 seconds as it starts.
- What tells an interrupted session apart is its transcript. Its last `user` or `assistant` entry is then a `user` one whose text starts with `[Request interrupted by user`, in a list of blocks. Only bookkeeping lines follow, also after a stop and resume, until the next message. A command that Claude runs without asking the model, such as `/model`, adds `user` entries too: one with `isMeta`, then ones starting with `<command-name>` and `<local-command-stdout>`. The session is still listed as working and idle after it. A `!` command does ask the model. Pressing Escape at a permission prompt gives the same. Escape before Claude's first reply takes the message back instead, and the session is listed as before it.
- With `cleanupPeriodDays` set to 1, Claude deleted older transcripts about 10 minutes after an interactive `claude` was opened and left open. The sessions stayed listed with the same ids. `claude attach` then opened an empty conversation, and **sent the first prompt again** if the session had been started with one. One started without a prompt sent nothing.
- When the process of a waiting background session was ended, Claude started it again after 11 to 13 seconds and asked the model again. The session was `working` for as long as the model's new reply took, so a question that then comes back is a new one, and causes a new alert.

## What a link test that failed at random found (xterm.js 6.0.0)

- xterm.js looks for a link only when the mouse gets to another character. If the mouse leaves the terminal and comes back to the same character, the link there does not react.
- It remembers for the whole line that there was no link, until the mouse has been on another line. So a link that is printed under a resting mouse may not react either.

## What typing right after a resume found (Claude Code 2.1.358, Windows)

- When a stopped session is resumed with `claude attach`, its conversation shows after about half a second, but Claude goes on starting for up to about half a second more. What is typed meanwhile is kept, except that **one space can get lost**. Issue #57.
- It happens without this app too. With single letters separated by spaces, it lost one in 10 of 28 tries, always a space and never a letter. Probably Claude trims what was typed before it was ready.
- Claude turns on bracketed paste (`ESC[?2004h`) once it has started. Nothing was lost in 36 tries that waited for that, against 12 of 14 that did not. The real CLI tests wait for it.

## What the fake API experiment found (Claude Code 2.1.358, Windows)

The code is in `spikes/fake-api/`.

- The real `claude.exe` works against a fake API on 127.0.0.1 with an invented key, both `claude -p` and `claude --bg`. The server only had to answer `POST /v1/messages`, streamed and not.
- A new `CLAUDE_CONFIG_DIR` gave an empty session list and its own background service. `claude daemon stop --any` there stopped only its own sessions. The real session list, settings and login were the same afterwards.
- **A small model decides `state`.** After a turn ends, Claude sends the end of the last message to a small model, which answers `working`, `blocked`, `done` or `failed` as JSON. So the state of an idle session is a judgement and can be wrong. When the answer was not valid JSON, finished sessions stayed `state: working`, `status: idle`.
- Questions and permission prompts showed as `status: waiting` with `waitingFor`, as in the phase 2 table. New combinations, for background sessions:

| Situation | `state` | `status` | `waitingFor` |
|---|---|---|---|
| Turn ended, judged to need the user | `blocked` | `idle` | |
| Turn ended, judged to have failed | `failed` | `idle` | |
| The API refused the request (error 400) | `failed` | `idle` | |

- First run asks, in order: theme, approval of the key (No is selected), security notes, folder trust (No is selected).
- In a VS Code terminal it also offers to change that terminal's settings, **outside the config folder**, with Yes selected. Removing `TERM_PROGRAM` and the `VSCODE_` variables avoided the question.
- All of it can be prepared instead. In `.claude.json` in the config folder, set `hasCompletedOnboarding`, `customApiKeyResponses.approved` (the last 20 characters of the key) and `projects["C:/path/with/slashes"].hasTrustDialogAccepted`. This format is internal and may change.
- Without approval of the key, `claude -p` still uses it, but a background session says "Not logged in" and waits as `blocked`.
- With empty settings, background sessions started in auto mode: one command ran without asking, and another was refused because auto mode's safety check was unavailable. Setting `permissions.defaultMode` to `default` brought permission prompts back. Approving one through `claude attach` worked.
- A session gets the PATH of the command that started it, even when the background service was already running with another PATH. This is how issue #12 happens.
- A session keeps its id, its session id and its conversation when it is stopped and resumed through `claude attach`.
- Resuming fails with "No LLM gateway" if `ANTHROPIC_BASE_URL` was only in the environment. It worked with the address in `env` in `settings.json`. This would affect users of a gateway, not those with a normal login.
- After `claude daemon stop --any`, something can keep a session's folder open for a while: usually under half a second, once more than 8.
- With subagents that started subagents, a session stayed `state: working`, `status: idle` after all had finished, in three tries out of three, when the stand-in API replied instantly. It lasted until the next message. With replies after 0.3 seconds or more it became `done`. A real API is never instant, so this was not seen as a problem for users, but the cause inside Claude is unknown.
- Claude writes a folder for each session in `%TEMP%\claude`, outside `CLAUDE_CONFIG_DIR`, and leaves it there. `CLAUDE_CODE_TMPDIR` moves it.
- Two copies of the app with different `--user-data-dir` folders ran side by side, each with its own lock. A second copy with the same folder quit at once. With `CLAUDE_CONFIG_DIR` set, they listed only that folder's sessions.

## What issue #37 found (Claude Code 2.1.358, Windows)

The real `claude.exe` in its own config folder, against a stand-in API. The question was whether the `uuid` of the transcript's last `assistant` entry can tell two results of one session apart. It can.

- In 17 finished turns, that entry was already there when the list first said `done`, and its id was the same 8 seconds later. Those were plain replies, turns that ran a command and turns with a subagent.
- A failed turn also leaves an `assistant` entry, marked `isApiErrorMessage`, with a new id each time. In 1 of 8 failures the list said `failed` about 0.2 seconds before the entry was there.
- The id stayed the same when a failed or interrupted session was stopped and resumed without a message, and when Claude's background service was stopped and the session attached to again.
- A session interrupted with Escape while it ran a command stayed `state: working`, with `status: idle`, also after it was stopped and resumed. See "What settling the open issues found".

## What the tech debt experiments found (Claude Code 2.1.358, Windows)

The real `claude.exe` in its own config folder, against a stand-in API that answers almost at once. One try each, unless it says otherwise.

- A new session had a `status` within half a second, in four tries.
- When the process of a working session was ended from outside, it stayed `state: working` without a `status` for about 10 seconds. Then Claude started it again and it finished. What a shutdown of Windows does was not tried.
- When the process of a waiting session was ended, Claude started it again after about 10 seconds. It was then listed as `working` until the model had replied again, which was about 0.2 seconds here and is longer with a real API.
- A failed session is `state: failed`, `status: idle`. Stopping it leaves `failed` and removes `status`.
- A normal terminal session with a question has `status: waiting` and `waitingFor: input needed`, as background ones do, but no `state` or `id`. In its first moment it has no `status` either.
- Resuming a running background session in a normal terminal as well did not list it twice.
- A finished background session that was resumed in two normal terminals was listed three times with the same `sessionId`: the background one, still `state: done` with its `id`, and one `kind: interactive` entry for each terminal, with its own `pid` and `status` but no `id`. The background one said `done` all the time, also while a terminal was replying or waiting. A terminal's entry had no `status` for about 0.2 seconds after it appeared, and was gone within 3 seconds of closing the terminal.
- The transcript's last `assistant` entry kept its id when the session was attached to, stopped and resumed without a message, and changed with a new reply. The file's time also changes when a session is stopped or resumed, so it does not tell whether there is a new reply.
- The last write after `claude stop` came within 0.1 seconds.
- A stopped session whose transcript was deleted by hand stayed listed. Attaching to it began an empty conversation and **sent the prompt it was started with again**. Making the transcript 60 days old and running `claude -p` did not remove it, but Claude's own cleanup does the same, see "What settling the open issues found".

## What alerts found (Windows 11, Electron 45)

- Windows accepts notifications from the app without an installer or a Start menu shortcut, as long as it calls `setAppUserModelId`. Windows reported them as enabled and kept them in its notification history.
- Windows keeps a notification for 3 days if nothing removes it, also after the app that made it has closed. One left by an older version can look like a new bug. `ToastNotificationManager.History.GetHistory('agent-manager.demo')` in PowerShell lists them, and `ExpirationTime` minus 3 days is when each was made. The app's own were gone after it closed in 8 demo runs: with one or two notifications, minimized, with a session open, and closed the moment one appeared. Ending `npm run demo` with Ctrl+C leaves them listed, in two tries by hand, while closing the window with the X cleared them.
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
- The final report is a call to a tool named `SubagentHandback`. That tool is not always offered: against the stand-in API it was not, and the subagent's last message was the report.

## What the trust step found (Claude Code 2.1.358, Windows)

- Trusting a folder covers plain folders inside it, including new ones, but not Git repositories inside it. Those need their own trust.
- `claude "/exit"` in an untrusted folder shows the trust prompt, with No selected. It ends by itself after either answer, so the app then simply tries to start the session again.
- In the home folder `--bg` always fails, with "Workspace not trusted. The home directory is trusted one session at a time". Trust there is never recorded, so the app shows that error and does not offer the prompt.
- The app offers the prompt only when the `--bg` error says "Workspace not trusted. Run `claude` in … accept the trust prompt". If that wording changes, it shows the plain error instead.

## What the IDE step found

- electron-vite sets `NODE_ENV=production` for the app, which every program it starts would inherit. It also sets `ELECTRON_EXEC_PATH`, which makes another electron-vite project run this project's Electron. npm puts `node_modules/.bin` of this project and of every folder above it first on PATH, and describes the project in `npm_` variables. If the user chose no editor, it sets `EDITOR` to Notepad. `src/main/environment.ts` removes all of these at startup.
- Only VS Code was tested for real. Cursor, Devin (Windsurf) and VS Code Insiders are listed too, but were not installed here.
- Windsurf was renamed Devin Desktop on 2 June 2026, as an ordinary update, and its program on Windows is now `Devin.exe`. [Its maker says so](https://docs.devin.ai/desktop/devin-desktop-faq), but not in which folder it is. The app looks in `Devin` for new installs and in `Windsurf` for updated ones. Both are guesses.
- The separate Devin command line program is also called `devin.exe`, in `%LOCALAPPDATA%\devin\cli\bin`. It is not the IDE, so the app must not look for that name alone.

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

## What remembering the window's place found (Electron 45.8.2, Windows 11, 2026-12-31)

Tried with a main monitor at 100% and a second one at 125%.

- Electron's own `windowStatePersistence` does not work on the scaled monitor: the window opened a quarter larger at every start. It also forgot that a window was maximized if it was closed while minimized. So `src/main/windowPlace.ts` does it instead. Try Electron's again after an upgrade, because it is marked experimental.
- `setBounds` gives a wrong size when it moves a window to a monitor with another scale. Calling it a second time corrects that.
- On the scaled monitor, sizes come back 1 or 2 pixels larger than they were set. Saving them at every start makes the window grow.
- `isMaximized()` is false while a maximized window is minimized, and no `unmaximize` event comes. `getNormalBounds()` stays right.
