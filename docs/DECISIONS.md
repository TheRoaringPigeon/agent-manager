# Decisions

Newest first.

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
Archiving takes a session off the board and lists it in a separate Archived tab, with search and Restore. It is manual only and not available while a session is running. The user first asked for a way to kill sessions they never want back. Archive does that job, because Claude keeps the conversation either way.

The plan is to reuse the CLI: `claude rm <id>` to archive, and `claude --bg --resume <session-id>` to restore. Neither has been tried yet. To settle when building it:
- The CLI may not list a session after `rm`, so the app probably has to remember archived ones itself.
- `rm` also deletes a worktree that Claude made for the session, and refuses if that is not safe, such as with unpushed commits. Say so before archiving, and show a refusal instead of forcing it.
- A finished session can still have a live program. Decide with the user whether Archive stops it first, or appears only once it is stopped.
- Claude deletes old conversations, after 30 days unless `cleanupPeriodDays` says otherwise. The tab must handle one that can no longer be restored.

## 2026-12-29: Electron, TypeScript and React
Running real Claude terminals in a Windows window is the hardest part, and VS Code's terminal uses the same pieces (xterm.js and node-pty). Python with pywebview was considered, but adds a second language and a local web server. Docker does not fit, because the app must launch Claude on Windows and reach local folders.

## 2026-12-29: Reuse the Claude CLI
The CLI already lists, starts, attaches to and stops background sessions. We build the board around those commands and show the real terminal instead of recreating it. Sessions we want to control are started or resumed from the app.

## 2026-12-29: Scope
Windows only and single user. Subagents are watch only. No queue and no session limit. Phone access waits until the desktop workflow is proven.

## 2026-12-29: Public repo, no license for now
Reference photos and session data stay out of Git. Commits use GitHub's noreply address.
