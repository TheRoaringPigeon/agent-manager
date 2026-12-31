---
name: debate-review
description: This project's code review. A finder subagent looks for anything that could go wrong, a skeptic subagent tests what it found, and the supervisor fixes and reports only what matters. Use when the user asks for a code review of this repo. Do not start it unasked, because it spawns subagents.
---

# Debate review

You are the supervisor. The user asks once and wants to be able to trust the answer: the important problems found and fixed, and nothing else to think about. "Nothing important found" is a good and common result. Never pad it.

Run this from the main conversation, because you need to spawn subagents and ask the user questions. If you cannot spawn subagents, tell the user instead of playing every role yourself.

Asking for this review is the user's permission to spawn the subagents below and to fix what meets the bar. If they asked for findings only, stop after step 5.

A change is reviewed once, when its branch is finished and before its pull request is opened. If this one already has a `verdict.md` in `.agents/reviews/`, say so before spawning anything, and go on only if it changed a lot since, could lose data, or the user still wants it. `docs/CODE_REVIEW.md` says why.

## The bar

A finding **matters** if it is proven or confirmed and, in steps this user could realistically take, it does one of these:

- loses or damages data or work
- does something the user did not ask for, or leaves something running unseen
- shows something false that they would act on
- crashes or freezes the app, shows an error dialog, leaves them stuck, or makes a main feature fail
- opens a security hole, or puts private details in this public repo
- breaks something that worked, a requirement or decision written in `docs/`, or a rule in `AGENTS.md`

Rare still matters when the harm is a crash, lost data or something that cannot be undone. Judge a timing problem by its harm, not by whether a test happened to hit it. Everything else is **minor**: things that put themselves right, wording, structure, missing tests, slowness nobody notices. Minor findings are written down and not fixed.

## 1. Set the scope

Use what the user named. Otherwise review the uncommitted changes, including untracked files, which `git diff` leaves out. If there are none, review the branch against `development`. If that is empty too, ask.

Create `.agents/reviews/<YYYY-MM-DD-HHMM>/` for this run. It is ignored by Git, because the repo is public and findings may describe security holes. Write `scope.md` there: the files under review, how to see the changes, what the change is meant to do, and that nobody may change project files, touch real Claude sessions, or run a build or the window tests, which share one output folder. Say too that nobody may run the real `claude`: an experiment that looks programs up by name gets a PATH holding only its own stand-ins.

Do not mention earlier reviews or your own suspicions.

## 2. Find

Spawn one finder with a fresh context. Give it the run folder and tell it to follow `.agents/skills/debate-review/finder.md`.

For a change of more than about 800 lines, spawn two finders with the same instructions, in parallel, and have the second write `finder-2.md`. In a test on a change that size, one finder alone missed an important bug that two had both found.

Also in parallel, add one that looks only for security problems if the change starts programs, opens links, handles secrets, or takes in content written by strangers.

## 3. Test

When finding is done, spawn one skeptic for everything found. Tell it the run folder and to follow `.agents/skills/debate-review/skeptic.md`. Skip it only if there are no findings and nothing was cleared.

## 4. Judge

Read all the reports. Hold each finding against the bar yourself, and check in the code the fact it turns on. Do not drop a finding because it is awkward to fix, or keep one because both agents liked it.

Give each one verdict: **fix**, **ask the user**, **open**, **minor** or **false**. **Open** is for one that would matter but is unproven: say what would settle it. Ask only when it matters and the answer is the user's preference: it changes what the app does or looks like, goes against `docs/DECISIONS.md`, adds a dependency, or needs much more work than the original change.

## 5. Record

Write `verdict.md` in the run folder: each finding's ID, place, verdict and the reason in a sentence or two. For each fix, also say what must be true once it is fixed.

If there is anything to ask, ask it all together before fixing. Explain each problem in plain words and say what you recommend. Assume they have not read the reports. Their answer is final.

## 6. Fix

Copy every file about to change into `before/` in the run folder, keeping its path. The work under review is often uncommitted, so Git cannot restore it.

Use one fixer, or several only if the fixes are large and share no files. Give it the finding IDs, the files it owns, the run folder, and tell it to follow `.agents/skills/debate-review/fixer.md`.

## 7. Verify

Compare the changed files with `before/`. Check that each finding is really fixed, nothing unrelated changed, and the fix itself cannot fail in a way that meets the bar. Then run every check listed in `AGENTS.md` yourself. Send failures back to the fixer. If a fix still fails after two tries, stop and tell the user.

Add the outcome of each fix to `verdict.md`. Update the project docs if a fix made them wrong. Unless the review is of a PR by someone else, open a GitHub issue for anything marked **open** and any minor finding the user would notice, as `AGENTS.md` describes under "Known problems". Security holes go only in your report. Update the task's notes in `docs/tasks/` with the result and what comes next. Do not commit, and do not start another round of review: this one is finished.

## 8. Report

Start with the conclusion in one line: ready to commit, or what stands in the way. Then, briefly:

- What mattered and was fixed, each as what the user would have experienced.
- Anything marked open, with the quickest way to settle it.
- The check results.
- One line with the number of minor findings, any issues opened, and where `verdict.md` is. List them only if the user asks.
