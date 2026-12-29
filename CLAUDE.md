@AGENTS.md

Shared instructions belong in `AGENTS.md`. Put only Claude Code specifics here.

- Claude Code does not look for skills in `.agents/`. Each skill there needs a small pointer in `.claude/skills/`.
- When the user asks for a code review, use the `debate-review` skill, not the built-in `code-review`, unless they name the built-in one.
