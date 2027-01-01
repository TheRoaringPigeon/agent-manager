---
name: open-pr
description: Commits, checks, pushes and opens a GitHub pull request in this project's format, and merges one when the user says so. Use when the user asks to open, create, update or merge a PR in this repo.
---

# Open a pull request

Asking for a PR is the user's permission to commit the work it covers, push that branch and open the PR. It is not permission to merge.

Commit format and branch names are in `AGENTS.md`, under "Commits and pull requests".

## 1. Prepare the branch

- Run `gh auth status`. If `gh` is missing or signed out, ask the user to fix that. Do not look for a token yourself.
- Never work on `development` or `main`. If the change is there, move it to a new branch.
- Look at `git status` and at every commit the PR would contain. One PR holds one change. If it holds several, suggest a split.
- Commit only what belongs to the change. Tell the user about anything left over.
- The base is `development`, unless the branch builds on another PR that is still open. Then the base is that PR's branch.
- Only `development` itself goes into `main`, when the user asks to release. Open that PR with `--base main --head development`. Merging it builds a draft release, so follow the `release` skill.

## 2. Check

- Run every check listed under "Checks" in `AGENTS.md`. If one fails, stop and tell the user.
- The repo is public, and so is everything pushed to it. Read every commit with `git log -p <base>..HEAD`, not only the combined diff, which hides anything added and later removed. Look for photos, transcripts, session data, session links, tokens, email addresses (noreply ones are fine), and personal names or paths. If you find any, stop before pushing. Removing it in a later commit does not hide it.
- Make sure the docs listed under "Keep the docs current" match the change. Every known gap that will outlive this PR has a GitHub issue, as described under "Known problems" there.

## 3. Push and open

Push with `git push -u origin <branch>`. If the branch already has a PR, update that one.

The title uses the commit format. With several commits, it describes the change as a whole. Write the description to a temporary file outside the repo and pass it with `--body-file`, so that the shell does not change it:

```markdown
## What
What is different for the user or the next developer.

## Why
The problem it solves, and any choice a reviewer might question. If it fixes an issue, end with `Fixes #<number>`.

## How it was tested
The checks that ran and their results, and what was tried by hand. Say what was not tested.

## Known gaps
What is unfinished or left for later, with its issue number. Leave this section out if there is nothing.
```

- Say only what is true of this branch now. Do not copy test counts from an earlier run.
- For a visible change, offer the user screenshots from the demo to add. `gh` cannot upload images.
- If the base is another PR's branch, start with "Builds on #<number>. Merge that first."
- Open it as a draft if anything is unfinished.
- Whenever you change the description of an open PR, also add a comment that says what changed in it and why, starting with `**Claude:**`. Pass it with `gh pr comment <number> --body-file`.

Update the task's notes in `docs/tasks/` with the PR and what comes next. Then give the user the link and anything they should know before merging.

## 4. Merge, only when the user says so

Permission covers the PRs the user named, and no others.

1. Wait for the checks on GitHub with `gh pr checks <number> --watch`. Then check that the PR has no conflicts, failing checks or unresolved comments. If it has, tell the user instead of merging.
2. Merge with a merge commit: `gh pr merge <number> --merge`. Do not delete the branch yet.
3. If another PR uses this branch as its base, point that one at `development` first: `gh pr edit <number> --base development`. Deleting its base branch could close it.
4. Update local `development`, then delete the merged branch on GitHub and locally (`git branch -d`, never `-D`). Never delete `development`, also after merging it into `main`: then only update local `main`.
5. If that finishes the task, move what is still open to GitHub issues, or tell the user if it is private, and delete the task's notes in `docs/tasks/`. Otherwise update them.
