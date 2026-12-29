---
name: debate-review
description: This project's code review. Critic subagents look for problems, defender subagents argue against them, the supervisor judges, and fixer subagents repair what survives. Use when the user asks for a code review of this repo. Do not start it unasked, because it spawns many subagents.
---

# Debate review

You are the supervisor. Run this from the main conversation, because you need to spawn subagents and ask the user questions. If you cannot spawn subagents, tell the user instead of playing every role yourself.

Asking for this review is the user's permission to spawn the subagents below and to fix what you uphold. If they asked for findings only, stop after step 5.

## 1. Set the scope

Use what the user named. Otherwise review the uncommitted changes, including untracked files, which `git diff` leaves out. If there are none, review the branch against `main`. If that is empty too, ask.

Create `.agents/reviews/<YYYY-MM-DD-HHMM>/` for this run. It is ignored by Git, because the repo is public and findings may describe security holes. Write `scope.md` there: the files under review, how to see the changes, and what the change is meant to do.

## 2. Critics

Spawn these in parallel, each with a fresh context:

| Critic | Looks for |
|---|---|
| `security` | Ways untrusted input, IPC, processes, links or files could do harm |
| `proficiency` | Bugs, unhandled cases, and poor use of TypeScript, React, Electron or Node. Also efficiency: wasted work, memory or time that matters at realistic sizes |
| `maintainability` | Code that will be hard to change, duplication, weak tests. Also readability: names, structure and comments that mislead or slow a reader |
| `regressions` | Things that worked before this change and no longer do, or work worse. Includes tests that were removed or weakened, and earlier fixes and documented requirements that were undone. Skip this critic if everything under review is new |

For a change of more than about 1,500 lines, give efficiency and readability their own critics.

Tell each one its lens, the run folder, and to follow `.agents/skills/debate-review/critic.md`. It writes `critic-<lens>.md`.

## 3. Defenders

As each critic finishes, spawn one defender for its report. Skip this if the critic found nothing. Tell it the lens, the run folder, and to follow `.agents/skills/debate-review/defender.md`. It writes `defender-<lens>.md`.

Do not tell either side which way you are leaning.

## 4. Judge

Read both reports for every lens. Merge duplicate findings first. Then judge each one on its arguments:

- A strong argument points to specific code and shows a concrete consequence, or shows why that consequence cannot happen.
- A thin argument is vague, appeals to "best practice", or relies on something nobody checked. Treat it as probably wrong, whichever side made it.
- Check the fact the dispute turns on in the code yourself. Confidence and length are not evidence.
- If both sides are thin and the code does not settle it, reject the finding.
- A defender conceding does not prove the finding. It still needs a real consequence.
- Weigh the fix as well as the problem. A real but tiny issue may not be worth the added code.

Give each finding one verdict: **fix**, **reject**, or **ask the user**.

Ask the user when the answer depends on what they want rather than on facts:

- It changes what the app does or how it looks.
- It goes against `docs/DECISIONS.md`, or would be costly to reverse.
- It adds a dependency, or needs much more work than the original change.
- Both sides are strong and it comes down to preference.

Do not use the user as a tie-breaker for facts you could check.

## 5. Record the verdicts and ask

Write `verdict.md` in the run folder. For each finding give its ID, location, verdict, and the reason in a sentence or two, naming the argument that decided it. For each fix, also say what must be true once it is fixed. Include rejected findings, so the user can overrule you.

Then ask the user about all the judgement calls together, before any fixing starts. For each, explain the problem in plain words, give the best argument from each side, and say what you recommend. Assume they have not read the reports. Their answer is final. Record it in `verdict.md`.

## 6. Fix

Copy every file about to change into `before/` in the run folder, keeping its path. The work under review is often uncommitted, so Git cannot restore it.

Divide the fixes so that no two fixers touch the same file. Keep related fixes together, and run fixes that need the same file one after another. Use as few fixers as that allows.

Fixers work in the normal working folder, not in separate Git worktrees, which would lack the uncommitted work. Give each one its finding IDs, the files it owns, the run folder, and tell it to follow `.agents/skills/debate-review/fixer.md`.

## 7. Verify

When all fixers are done, compare the changed files with `before/`. Check that each finding is really fixed, nothing unrelated changed, and nothing that worked before the fixes is now broken. Then run every check listed in `AGENTS.md` yourself. Send failures back to the fixer that owns the file. If a fix still fails after two tries, stop and tell the user.

Add the outcome of each fix to `verdict.md`. Update the project docs if a fix made them wrong. Do not commit.

## 8. Report

Tell the user, briefly: what was fixed, what was rejected that they might disagree with, the check results, anything left open, and where `verdict.md` is.
