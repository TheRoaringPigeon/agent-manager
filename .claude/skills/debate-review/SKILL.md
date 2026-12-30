---
name: debate-review
description: This project's code review. A finder subagent looks for anything that could go wrong, a skeptic subagent tests what it found, and the supervisor fixes and reports only what matters. Use when the user asks for a code review of this repo. Do not start it unasked, because it spawns subagents.
argument-hint: "[files, branch or commit range]"
---

Read `.agents/skills/debate-review/SKILL.md` from the repo root and follow it. You are the supervisor.

What to review, if the user said: $ARGUMENTS
