# agent-manager

A Windows desktop app for watching and controlling all your Claude Code sessions from one window.

**Status:** early. The live board works, you can open, start, stop and resume sessions, watch their subagents, open their folders in your IDE, and get a notification when one needs you.

## Run it

Needs Windows, Node.js and the native Claude Code install (`claude.exe`).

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

## What it will do

- Show every session on a board, grouped by project folder: Running, Needs you, Done.
- Open a session's real Claude terminal with a click, and type into it.
- Show the subagents working under each session.
- Start, stop, resume and archive sessions.

## Built with

Electron, TypeScript and React, with xterm.js and node-pty for the terminals. It builds on the background session commands already in the Claude Code CLI.

## Docs

- [Roadmap](docs/ROADMAP.md): the phases and where we are
- [Real CLI tests](docs/REAL_CLI_TESTS.md): the plan for testing against the real Claude Code, and for CI
- [Known issues](https://github.com/TheRoaringPigeon/agent-manager/issues): problems and gaps still to deal with
- [Findings](docs/FINDINGS.md): how Claude Code was seen to behave
- [Decisions](docs/DECISIONS.md): what we chose and why
- [Code review](docs/CODE_REVIEW.md): how we review changes, what it costs and why
