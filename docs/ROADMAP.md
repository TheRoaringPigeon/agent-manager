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
- [x] Alerts when a session needs you
- [x] New badge on unopened results
- [x] Archive: once a session is stopped, a button takes it off the board, and an Archived tab lists it with search and Restore. See "Archive is a tab" in `docs/DECISIONS.md`
- [x] Open a session's project folder in my IDE, with a choice of which IDE (VS Code first)
- [x] Branch, model, open folder and the IDE button, in a strip under an open session's header. See "Session details are a strip" in `docs/DECISIONS.md`
- [x] Windows installer, releases on GitHub, and updates offered when the app starts
- [x] Remember the window's size and position: closed on another monitor, it opens there again. If that monitor is gone, it opens where it can be seen
- [x] Colour palettes, and animations on the session cards that move while a session works. Another animation comes each day, unless the user chooses one. See "A new animation each day" in `docs/DECISIONS.md`
- [x] CI: run every check on every PR, including tests against the real Claude CLI. It has its own plan in `docs/REAL_CLI_TESTS.md`

## 7. Next
Each item needs its details settled with the user before it is built.
- [x] Open in repository: a button in an open session opens its branch on GitHub, GitLab or Bitbucket. See "A repository button opens the session's branch" in `docs/DECISIONS.md`
- [x] Settings: a gear icon replaces the palette icon and opens a settings dialog, with sections for appearance, sessions (remote control, IDE, terminal text size), alerts, and the version with a check for updates. See "Settings apply at once" in `docs/DECISIONS.md`
- [ ] Tray icon and starting with Windows, the next task. The user wants a tray icon, and a toggle in Settings that starts the app together with Windows. Still to be decided: whether the app then starts only in the tray, whether closing the window keeps it running there, and what the icon shows and its menu offers
- [x] Notification system: one consistent way to tell the user what happened inside the app, good or bad. See "Events are notifications, ongoing problems stay in place" in `docs/DECISIONS.md`

## Stretch
- [ ] Phone access, with its own security design
