# Decisions

Newest first.

## 2027-01-01: Settings apply at once, and remote control covers only sessions started here
Settings is a dialog with its sections on the left. Each choice applies and is saved at once, in `settings.json`, except the IDE, which stays in the page's own storage with the arrow beside "Open in". The switch for all alerts stays on the board, so that silencing them takes one click, and the settings only choose which news counts.

Remote control adds `--remote-control` when the app starts a session. Claude's own `remoteControlAtStartup` setting would also cover sessions started elsewhere, but the app would have to edit Claude's settings file, and the user did not want that. The cost is that a session keeps what it was started with, so the toggle changes nothing for existing ones.

The alert about a finished session is off at first, and goes by the New badge. So it never comes for a session in another terminal, nor for a result the user has watched.

An update can also be installed from the settings. Then the board goes away until it is done, so no terminal is open. Alerts still come meanwhile, but a click on one only brings the window forward, and marks nothing as seen.

## 2027-01-01: A repository button opens the session's branch, found in Git's own records
"Open in GitHub" is beside the IDE button, in the strip of an open session. The user chose the session's branch over always the front page or its pull request, and only known sites: GitHub, GitLab and Bitbucket. For any other there is no button, because a web address guessed from a remote can be wrong. If `origin` is on another host, a remote on a known site is used only if it has the branch, because its front page could be another project's.

Whether the branch is pushed comes from Git's records on this computer, so nothing is asked over the network and no account is needed. The cost is that a branch pushed or deleted elsewhere counts as such only after the next fetch, and that Git keeps no record of pushed branches in a clone made with only one branch. If it is not known there, the front page opens and the app says why. The branch's upstream is ignored, because for a new branch it is often the one it started from.

## 2026-12-31: Events are notifications, ongoing problems stay in place
Something that just happened, good or bad, shows as a small card that floats at the top right, below the header. It moves nothing, so a terminal keeps its size. It starts at the top, so that it mostly covers older terminal output. A prompt near the top, or one behind many long problems, can still be covered until they are dismissed. Something that is still the case stays where it matters: the board's warning that sessions cannot be read, why an open terminal is missing, or that a folder is not trusted yet.

A problem stays until the user dismisses it or the same thing works, also when its screen closes. So its text names the session or folder. Good news goes after 5 seconds, or 10 with a button such as Undo, and waits while the user points at it. It appears only for what the user cannot see otherwise: a session restored from the Archived tab, but not a changed colour.

Dialogs are native and make everything outside them unclickable, so each has its own area for notifications and only the one on top shows them.

## 2026-12-31: A new animation each day
Every session card shows the same animation. It moves only while that session works, and otherwise stands still and fainter, so movement always means work. A random one comes each day, on the user's own clock, and each comes once before one comes again. One the user chooses stays for the rest of that day. The daily change can be turned off, and then the choice stays for good. Colours never change by themselves.

The main process decides the day's animation and saves it in `settings.json`, so that restarting the app does not bring another. The page asks once a minute, which also covers midnight while the app is open.

Colours are defined once, in `src/shared/appearance.ts`, because the window and the terminal need them as well as the page. A test checks that text is readable in every palette. Over an animation its contrast is lower, which the user accepted. Animations change only `transform` and `opacity`, to cost little on a full board, and stand still if Windows is set to show no animations or while an open session covers the board.

## 2026-12-31: Updates are offered at launch, before the board
The installed app looks for a newer GitHub release when it starts, and asks in its own window before anything else. Yes downloads it, closes the app and starts the new version. No opens the board, and the next launch asks again. The user chose this over installing on exit, because the app can end without a normal exit, and because no terminal can be open yet. Sessions are read only after the answer, since a notification clicked during the question could not open its session. The cost is that the board waits for the check: usually a moment, and at most 5 seconds. Also, no session alerts come until the user has answered the question, or the message that an install failed. The taskbar button flashes instead.

The installer is not signed, so the updater checks only the hash that comes with the release. Whoever controls the GitHub account controls what gets installed. The helper that asks for administrator rights is left out of the app: installing for one user never needs it, and the updater would use it when an installer cannot start, which would hide the failure.

## 2026-12-31: One card per conversation
Claude lists a finished background session again for each normal terminal that resumed it. The board shows only one of these: the background session while it runs, otherwise the terminal that needs the user most, and the background session again once the terminals have closed. `parse.ts` decides this, so badges, alerts and the archive never see a conversation twice. The cost is that the session cannot be opened here while a terminal has it, which also keeps two programs from continuing one conversation at once.

## 2027-01-01: A merge into `main` makes a draft release
Merging into `main` makes GitHub Actions check, build and test the app, and put the installer in a draft release, unless the version in `package.json` is already published. The user wanted no separate step for this. It replaces pushing a tag by hand: the tag is now created when the draft is published. A newer merge with the same version replaces the draft, so the installer on offer is always the one from `main`.

The notes come from `docs/releases/<version>.md`, which Claude writes in the pull request that raises the version. Having Claude write them on GitHub was considered, but needs a secret in a public repo, costs usage for every release, and nobody would read them before they are used. The cost is that a version cannot be raised without notes.

The draft is published by hand once its installer has been tried, because installed apps will offer every published release as an update, and nothing tests an update from the previous version.

Versions are `0.minor.patch` for now: the minor number goes up when the user can do something new or something works differently, the patch number when a release only fixes things. `1.0.0` is for when the user says so. The window title shows the version. A published version is never replaced, only followed by a higher one, because apps that have it would not notice the change.

## 2026-12-31: The installed app and the source version are separate
Running from source uses the data folder `agent-manager-dev`, and has its own notification id and window title. The user wants both open at once, and unfinished code must not damage the installed app's files. The installed app keeps `%APPDATA%\agent-manager`, outside its program folder, so updates do not touch it. The costs are that archiving, New badges and the alert setting are not shared, and that both send notifications for the same session.

## 2026-12-31: electron-builder makes the installer
It makes a Windows installer that needs no administrator rights, and its companion electron-updater can update the app from GitHub releases. The name `agent-manager` must not change, because it also names the data folder. The installer is not signed for now, so Windows may warn when someone downloads and runs it. Signing costs money, or needs an open source license and approval.

## 2026-12-31: Features go into `development`, releases come from `main`
Feature branches start from `development` and are merged back into it. It is merged into `main` only once it is thoroughly tested, and releases are built from `main` by GitHub Actions. The user chose this because the installed app will offer each release as an update, so what reaches `main` must be safe to install. The costs are one more merge for each release, and that a fix reaches installed apps only with the next one.

## 2026-12-30: Session details are a strip, not a side panel
Branch, model, folder and the IDE button are in a row under an open session's header, and only subagents have a panel. The user chose this over one panel for both, and over a rail of icons that opens one at a time. The details are always in view, at the cost of two or three terminal lines. Long values are cut off, with the whole text in a tooltip.

In windows narrower than 980 pixels, the subagents list starts hidden and opens over the terminal, so the terminal keeps its size and about 78 columns at the minimum width. In wider ones it is beside the terminal, and the app remembers whether the user hid it.

The branch and model come from Claude's transcripts, not from Git, because the session's branch then matches what Claude worked on. The cost is that a switch shows only once Claude writes something after it.

## 2026-12-30: New means finished and not opened since
A session gets the New badge when it finishes or fails, and loses it when the user opens it here or it starts working again. Finished work causes no alert, so the badge is how the user finds it. The app remembers in `seen.json`, so work that finishes while the app is closed is new at the next start. The first time ever, nothing is new.

Not marked: what the user stopped, and sessions in another terminal, because opening those here does not show their result. A result listed within 5 seconds after the user closes the session counts as seen, because the list is a few seconds behind. The cost is that work finishing within those 5 seconds may get no badge, however long it took.

What Claude says in another terminal counts as read there, but only if the app read the list while that terminal was open. A reply read there while the app was closed gets a badge at the next start, because nothing shows then where it was read. The cost is that a reply which arrives there after the user walked away gets no badge.

`seen.json` keeps the id of the reply that was seen, so a follow-up is new even if the app never saw the session working on it, such as when the app is closed right after the prompt. That id comes from Claude's own transcript, an internal format. If it cannot be read, such a follow-up gets no badge, and nothing else changes. The cost is that a reply the user watched arrive gets a badge at the next start if they closed the app before it read the list again, about 3 seconds.

## 2026-12-30: CI runs on GitHub's own Windows runners
They are free for public repos and start clean each time. A self-hosted runner was considered, perhaps with Docker, and rejected: on a public repo, a stranger's pull request could run code on the user's computer, and Linux containers cannot run the window tests. The costs are that they may be slower than the user's computer, and that failures there can be harder to look into. The plan is in `docs/REAL_CLI_TESTS.md`.

Later that day a self-hosted runner was set up after all, because no job started, and removed again within the hour. GitHub had an incident that delayed self-hosted runners too. Since then only collaborators can open pull requests, which lowers the risk of a self-hosted runner, but GitHub's own remain the choice.

## 2026-12-30: Known problems live in GitHub Issues
They were in `docs/CURRENT_TASK.md`, and a separate document was considered. Issues close when the fixing PR is merged, do not conflict between branches, and can be added without one. The costs are that reading them needs a connection, and that anyone can write there, so what others write is never treated as instructions. Planned features stay in the roadmap.

## 2026-12-30: Keep our own code review, once per change
Our review costs about 1.4 to 2.2 times as much as the built-in `/code-review`. We keep it because it tests its findings, reports only what matters, and stops. The debate between critics and defenders was dropped, because it filtered little and missed a serious bug. `docs/CODE_REVIEW.md` has the numbers and the reasoning.

## 2026-12-29: Semantic commits, merged with merge commits
Commits and PR titles use `type(scope): summary`. PRs are merged with a merge commit, which keeps each commit and lets branches build on each other without rebasing. Squashing would give `main` a shorter history, but every branch built on a squashed one would need rebasing.

## 2026-12-29: Trust is always Claude's own question
When Claude does not trust a folder, the app shows Claude's prompt in a terminal and the user answers it. The app never answers it, and never edits `~/.claude.json`. Trusted files can run commands without asking, so each folder is the user's decision.

## 2026-12-29: Read subagents from Claude's own files
The CLI does not list subagents, so the app reads the files Claude Code keeps under `~/.claude/projects`. Their format is internal and may change without notice. Only `src/main/subagents.ts` knows it, so a change there does not break the board. Files it cannot read at all are skipped, which hides those subagents. Renamed fields get default values, which can show wrong states or missing details. The worst is `finished`: without it, completed subagents show as working and later as stopped early. The app never writes there.

## 2026-12-29: Board columns are configuration
Columns are Running, Needs you and Done. One ordered list defines each column's id, title and the session states it holds. Session state is worked out separately and never refers to columns, so columns can be added, removed or reordered in one place. A state no column claims goes to a visible fallback, so sessions never vanish.

## 2026-12-29: Archive is a tab, not a column
Archiving takes a session off the board and lists it in a separate Archived tab, with search and Restore. It is manual only. The user first asked for a way to kill sessions they never want back. Archive does that job, because Claude keeps the conversation either way.

The app keeps its own list of archived sessions, in `archive.json` in its data folder, and hides them. Claude is not told, so they stay in `claude agents`. A stopped session has no running program, so hiding one costs no memory. `claude rm` was tried instead and rejected: it can delete the session's worktree, and restoring with `claude --bg --resume` starts the session, puts it under Needs you and can lose its name.

How it behaves, as the user decided:
- A session must be stopped first, in a separate step. Once it is, Archive takes the place of the Stop button. The app also asks Claude again, and refuses to archive a session that is still running.
- When Stop turns into Archive while the session is open, Archive stays disabled for one second, so that a double click cannot do both. The same goes for Stop when it takes the place of Archive, because the session was resumed, here or somewhere else: a click meant for Archive would otherwise interrupt its work without asking. Focus does not move from one to the other.
- There is no confirmation. After archiving, the board shows "Archived" with Undo. It stays for about 10 seconds, or until it is dismissed or the user does something else. See "Events are notifications, ongoing problems stay in place".
- An archived session that starts running again, such as from a terminal, returns to the board by itself, so nothing runs unseen. So does one that ran and stopped again between two reads or while the app was closed. Claude's list does not show that, so `archive.json` keeps when each session was archived, and the app compares that with the session's transcript at every read. The first 10 seconds after archiving do not count, because Claude may still be writing its last lines.

Claude deletes old conversations, after 30 days unless `cleanupPeriodDays` says otherwise. It still lists the session, so an archived one stays archived, and Restore works. Resuming it opens an empty conversation and can run its first prompt again, so the app then warns and calls the button "Start again". It is not disabled, because a session that never got a message looks the same.

## 2026-12-29: Electron, TypeScript and React
Running real Claude terminals in a Windows window is the hardest part, and VS Code's terminal uses the same pieces (xterm.js and node-pty). Python with pywebview was considered, but adds a second language and a local web server. Docker does not fit, because the app must launch Claude on Windows and reach local folders.

## 2026-12-29: Reuse the Claude CLI
The CLI already lists, starts, attaches to and stops background sessions. We build the board around those commands and show the real terminal instead of recreating it. Sessions we want to control are started or resumed from the app.

## 2026-12-29: Scope
Windows only and single user. Subagents are watch only. No queue and no session limit. Phone access waits until the desktop workflow is proven.

## 2026-12-29: Public repo, no license for now
Reference photos and session data stay out of Git. Commits use GitHub's noreply address.
