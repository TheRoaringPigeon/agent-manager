# agent-manager

A Windows desktop app for watching and controlling all your Claude Code sessions from one window.

**Status:** early, but usable every day. Expect changes from one version to the next.

## What it does

- Shows every session on a board, grouped by project folder: Running, Needs you, Done.
- Opens a session's real Claude terminal with a click, so you can type into it.
- Shows the subagents working under each session, and what they have done.
- Starts, stops, resumes and archives sessions.
- Notifies you when a session needs you, and marks finished work you have not opened yet.
- Opens a session's folder in your IDE, and its branch on GitHub, GitLab or Bitbucket.

Sessions keep running when you close the app.

## Install it

You need 64-bit Windows and the native Claude Code install (`claude.exe`).

1. Download `agent-manager-setup-<version>.exe` from the [latest release](https://github.com/TheRoaringPigeon/agent-manager/releases/latest).
2. Run it. It needs no administrator rights, and opens the app when it is done.

**Windows may warn you.** The installer is not signed, so Windows may say "Windows protected your PC". If you downloaded it from the link above, choose **More info**, then **Run anyway**.

**Updates.** When the app starts, it asks GitHub whether there is a newer release. If there is, it offers to install it. You can also check under **Settings > About**. Nothing is downloaded or installed unless you say yes.

**Uninstalling.** Use Windows Settings. Your Claude sessions are not touched. The app's own settings stay in `%APPDATA%\agent-manager`. Version 0.2.0 and older also leave copies of the installer in `%LOCALAPPDATA%\agent-manager-updater`. You can delete both folders.

## Run it from source

You also need Node.js.

    npm install
    npm start

Other commands:

- `npm run dev`: run with live reload
- `npm run demo`: run with invented sessions
- `npm run typecheck`, `npm test`, `npm run test:window`: checks
- `npm run test:cli`: check the app with the real Claude Code, away from your own sessions
- `npm run dist`: make the Windows installer, in `release/`
- `npm run test:packaged`: check the packaged app

Running from source keeps its own archive and settings, in `%APPDATA%\agent-manager-dev`, so it can be open beside the installed app.

## Built with

Electron, TypeScript and React, with xterm.js and node-pty for the terminals. It builds on the background session commands already in the Claude Code CLI.

## Docs

- [Roadmap](docs/ROADMAP.md): the phases and where we are
- [Real CLI tests](docs/REAL_CLI_TESTS.md): the plan for testing against the real Claude Code, and for CI
- [Known issues](https://github.com/TheRoaringPigeon/agent-manager/issues): problems and gaps still to deal with
- [Findings](docs/FINDINGS.md): how Claude Code was seen to behave
- [Decisions](docs/DECISIONS.md): what we chose and why
- [Code review](docs/CODE_REVIEW.md): how we review changes, what it costs and why
