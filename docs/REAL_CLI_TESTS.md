# Testing against the real Claude CLI

The plan for this work. Tick an item only once it is verified working. The rest of the project is in `docs/ROADMAP.md`.

**Status:** phase 1 was done on 2026-12-30, and the idea works. The answers are in `docs/FINDINGS.md`, under "What the fake API experiment found". Phases 2 and 3 are done too. Phase 4 runs on GitHub since 2026-12-31. The #12 test failed once for an unknown reason, see "Watch for".

## Goal

Changes that depend on how Claude Code behaves are checked by hand today. Issue #12 and alerts both ended with "please try it in a real session". Those checks should run by themselves on every pull request.

**Idea:** run the real `claude.exe` against a fake Claude API, a small local server that sends scripted replies, such as "run `where.exe tsc`" or "ask the user a question". Everything our app talks to stays real. The tests need no login and no secrets, cost nothing, and get the same replies every time.

| Layer | Claude | Runs | Catches |
|---|---|---|---|
| Unit and window tests, which exist | None, invented sessions | Every PR | Bugs in our own code |
| Real CLI tests | Real `claude.exe`, pinned version, fake replies | Every PR | Leaked PATH, start, stop, resume, waiting states, alerts |
| The same tests | Newest `claude.exe`, fake replies | Every night | A Claude update that breaks the app |

**Not covered:** whether a person notices a notification popup, and how a real model behaves.

## Safety rules

These tests run the same `claude.exe` as the user's real sessions.

- Always set `CLAUDE_CONFIG_DIR` to a new temporary folder, and check that it is set before every command. Without it, a command acts on the user's real sessions.
- `claude daemon stop --any` stops every session of its config folder. Never run it without that check.
- Record the real session list before and after an experiment, and compare. Read it only, and never write its contents to the repo.
- The fake server listens on 127.0.0.1 only, and only in tests. The app itself still opens no ports.
- Remove `TERM_PROGRAM` and the `VSCODE_` variables. Otherwise first-run setup may offer to change the user's real terminal settings.
- Set `CLAUDE_CODE_TMPDIR` to a folder of the test. Otherwise Claude leaves a folder for each session in the user's `%TEMP%\claude`.
- Use invented keys. A real key or token never goes into the repo, a test or a log.
- Clean up only the processes and folders the test made.

## Phase 1: experiment

On the user's computer, in `spikes/`. One real background session, in its own config folder, answered by the fake server. It should settle these questions, in this order:

- [x] Does `claude -p` get its reply from the fake server? This is the simplest case. Read https://code.claude.com/docs/en/llm-gateway-protocol first for what the server must answer.
- [x] Does a background session (`claude --bg`) work with an invented key? The documentation does not clearly say, and the app depends on it.
- [x] How are first-run setup, approval of the key and folder trust answered without a person? No documented way to skip them was found. The tests may have to answer them in a terminal, as the app's trust step does.
- [x] Can the fake server make a session run a command, ask a question, ask for permission, and finish? Compare what `claude agents --json --all` then reports with the tables in `docs/FINDINGS.md`.
- [x] Are the user's real sessions, settings and login untouched?

**Done when** every question has an answer in `docs/FINDINGS.md`.

**If background sessions refuse an invented key:** stop and decide with the user. The fallback is a nightly run with a real login stored as a GitHub secret. That uses the user's plan, its replies vary, and pull requests from strangers cannot use it.

## Phase 2: make the app testable this way

- [x] Read subagents and titles from `CLAUDE_CONFIG_DIR` when it is set. Before, a test would have read the user's real files, and users who set that variable saw no subagents.
- [x] Give a test copy of the app its own data folder. Otherwise it shares `archive.json`, `settings.json` and the single-instance lock with the real app, so it would quit at once if that is open. Electron's `--user-data-dir=<folder>` is enough, so the app needed no change.

## Phase 3: the first real CLI tests

In `e2e-cli/`, run with `npm run test:cli`, so that `npm run test:window` stays free of Claude.

- [x] The fake server and the setup and cleanup around it, as a shared helper like `e2e/launch.mjs`
- [x] Issue #12: a session in another folder runs `where.exe tsc` and does not find this project's copy. It failed without the fix in PR #35, and passed 46 times out of 47 with it
- [x] Alerts: a session asks a question, wants permission, and fails. Each causes one notification, and clicking it opens the session. It failed as it should with three faults put in on purpose
- [x] Start, stop, resume and archive a session from the app. It failed as it should with three faults put in on purpose
- [x] Subagents: one started by a session shows under it, as does one that a subagent started. It failed as it should with three faults put in on purpose

**Done when** they pass 10 times in a row on the user's computer, and fail when the behaviour they check is broken on purpose. Reached on 2026-12-30: all four tests passed in 10 runs in a row, about 40 seconds each.

Added on 2026-12-31, `new.test.mjs`: the New badge, for a watched reply, unwatched work, a follow-up while the app is closed, restarts and a first start. It failed as it should with four faults put in on purpose.

## Phase 4: run on GitHub

- [x] Decide the runner: GitHub's own Windows runners. See `docs/DECISIONS.md`
- [x] Workflow for every PR: typecheck, unit tests and window tests
- [x] Add the real CLI tests, with a pinned Claude version. They are a job of their own, beside the other checks
- [x] Give the workflow read-only permissions and no secrets
- [x] Require the checks before merging, for `main` and `development`, and update `AGENTS.md` and the PR skills
- [x] Before merging, take `test/real-cli-spike` out of the workflow's `push` list
- [x] Nightly run with the newest Claude version. `gh workflow run checks.yml` starts it by hand, which passed on 2026-12-31, when the newest was still the pinned 2.1.358. A failure reaches the user through GitHub's own email, so the workflow needs no right to write issues

### On GitHub

Both jobs passed at the first try on 2026-12-31, each in under two minutes, with the tests running side by side. In 6 runs of that commit, `e2e/alerts.test.mjs` failed once, because Windows gave its window the focus. The test now allows for that. `e2e-cli/lifecycle.test.mjs` failed once too, because Claude can lose a space that is typed while it starts (#57), and `e2e/terminal-pane.test.mjs`, because xterm.js replaced a link's elements between finding and clicking it. Both are fixed too.

**Watch for:** the tests keep the computer busy. On the user's, with 12 cores, three at once used all of them for about 14 seconds, up to half of that by Windows Defender. On GitHub's smaller runners that caused no failures so far.

`e2e-cli/path.test.mjs` failed once in 47 runs on 2026-12-30. The new session's terminal showed no prompt within 20 seconds, and the window did not give its text when asked, so the app may have been frozen. 35 more runs did not repeat it, nor did the 10 runs that ended phase 3. The helper now also reports whether the app's main process answers and what Claude lists, so read that first if it happens again.

Also two failures seen once on 2026-12-30 and never explained. `e2e/subagents.test.mjs` failed after about 2 seconds, and Node crashed with a segmentation fault while starting the demo through Playwright. If they happen on GitHub, find the cause instead of retrying until it passes.

## Phase 5: settle open questions

Use the same setup to answer these, and turn the answers into tests where that is useful.

- [x] #20: does a session resumed from the app keep running after its view is closed? Yes: 5 seconds later it was still the same process. `e2e-cli/lifecycle.test.mjs` checks this
- [x] #21, closed, see `docs/FINDINGS.md`: what do failed sessions, and terminal sessions waiting for input, report?
- [x] #22, closed, see `docs/FINDINGS.md`: what happens to an archived session once Claude deletes its conversation?
- [x] #25, closed, see `docs/FINDINGS.md`: can a session whose process ended mid-work stay listed as working?
- [x] #26, closed, see `docs/FINDINGS.md`: how long can a session take before it has a status?
- [x] #31, closed, see `docs/FINDINGS.md`: can one wait cause more than one alert? Only after Claude restarted the session and asked again, which is a new question

## What the documentation says

Read on 2026-12-30. `docs/FINDINGS.md` says which parts were then tried. Points marked * come from a summary of a long page, so check the wording before relying on them.

| Topic | What it says | Page |
|---|---|---|
| Fake server | `ANTHROPIC_BASE_URL` sends requests elsewhere. It needs a key or token set too | `env-vars`, `llm-gateway` |
| Background sessions | They sign in with stored credentials*. They take the server address from `env` in a settings file, not reliably from the shell* | `agent-view` |
| Isolation | With `CLAUDE_CONFIG_DIR`, settings, history, login and the background service are separate* | `authentication`, `agent-view` |
| PATH | A background session gets the PATH of the shell that started it*. Other variables are not mentioned | `agent-view` |
| Background service | `claude daemon stop --any` stops it and its sessions*. Whether it ends by itself is not mentioned | `agent-view` |
| Pinned version | `& ([scriptblock]::Create((irm https://claude.ai/install.ps1))) 2.1.358` | `setup` |
| Staying pinned | `DISABLE_AUTOUPDATER=1` | `setup` |
| Quiet network | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` turns off telemetry and updates | `env-vars` |

The pages are under `https://code.claude.com/docs/en/`.
