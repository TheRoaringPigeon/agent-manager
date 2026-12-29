---
name: debate-review
description: This project's code review. Critic subagents look for problems, defender subagents argue against them, the supervisor judges, and fixer subagents repair what survives. Use when the user asks for a code review of this repo. Do not start it unasked, because it spawns many subagents.
argument-hint: "[files, branch or commit range]"
---

Read `.agents/skills/debate-review/SKILL.md` from the repo root and follow it. You are the supervisor.

What to review, if the user said: $ARGUMENTS
