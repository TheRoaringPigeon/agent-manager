# Roadmap

Tick an item only once it is verified working.

## 1. Project setup
- [x] Create the Git repo
- [x] Install Node.js LTS
- [x] Add `.gitignore`, README, `CLAUDE.md` and docs
- [x] First commit
- [x] Create the public GitHub repo and push

## 2. Prove the risky parts
If this phase fails, revisit the stack before building more.
- [x] Type into `claude attach` inside an Electron window
- [x] Tell "Needs you" and "Done" apart reliably
- [x] Find where subagent activity can be read
- [x] Confirm sessions keep running when the app closes

## 3. Read-only board
- [x] Session list with live updates
- [x] Rows by project folder, columns from config
- [x] View-only cards for sessions started elsewhere

## 4. Interact
- [x] Click a card to open its live terminal
- [x] New session, Resume and Stop

## 5. Subagents
- [x] Show subagents under their supervisor session
- [x] View subagent output (watch only)

## 6. Polish
- [x] Review and trust a new folder when starting a session in it
- [ ] Alerts when a session needs you
- [ ] New badge on unopened results
- [ ] Archive: a button takes a session that is not running off the board, and an Archived tab lists it with search and Restore. See "Archive is a tab" in `docs/DECISIONS.md`
- [x] Open a session's project folder in my IDE, with a choice of which IDE (VS Code first)
- [ ] Side panel: branch, model, open folder, and the IDE button. Must decide how side panels share space in narrow windows: the subagents panel leaves the terminal about 46 columns at the minimum window width, left until then by the user's decision on 2026-12-29. Moving the IDE button here also solves the crowded session header in narrow windows, where the name can vanish and, with two or more IDEs, Close can be pushed out of view
- [ ] Windows installer
- [ ] CI: run the typecheck, unit tests and window tests on every PR. The user suggested a self-hosted runner, perhaps with Docker. Decide between that and GitHub's own Windows runners: a self-hosted runner on a public repo can run a stranger's code on the user's computer, and Linux containers cannot run the window tests

## Stretch
- [ ] Phone access, with its own security design
