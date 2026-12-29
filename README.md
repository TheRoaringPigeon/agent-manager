# agent-manager

A Windows desktop app for watching and controlling all your Claude Code sessions from one window.

**Status:** early planning. There is nothing to run yet.

## What it will do

- Show every session on a board, grouped by project folder: Running, Needs you, Done.
- Open a session's real Claude terminal with a click, and type into it.
- Show the subagents working under each session.
- Start, stop, resume and archive sessions.

## Built with

Electron, TypeScript and React, with xterm.js and node-pty for the terminals. It builds on the background session commands already in the Claude Code CLI.

## Docs

- [Roadmap](docs/ROADMAP.md): the phases and where we are
- [Current task](docs/CURRENT_TASK.md): what is being worked on now
- [Decisions](docs/DECISIONS.md): what we chose and why
