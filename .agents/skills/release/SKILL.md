---
name: release
description: Releases a new version of agent-manager, from the version number to the published GitHub release. Use when the user asks to release, tag or publish a version of this repo.
---

# Release a version

Installed apps will offer each published release as an update, so ask the user before each step marked **Ask**. A yes to one is not a yes to the next.

Commit format is in `AGENTS.md`. How versions are numbered is in `docs/DECISIONS.md`.

## 1. Choose the version

- List what is new: `git log --first-parent --oneline <last tag>..development`. If there is no tag yet, the first release is the version already in `package.json`.
- Suggest the number and say why. **Ask.**
- If `package.json` has another number, change it on a branch `chore/release-<version>` with `npm version <version> --no-git-tag-version`, which also updates `package-lock.json`. Commit it as `chore: release <version>`, and take it into `development` with the `open-pr` skill.

## 2. Bring it into `main`

- **Ask** whether `development` is tested well enough. Show what is still open in `docs/MANUAL_TESTS.md`.
- Open the PR from `development` into `main` with the `open-pr` skill, and merge it when the user says so. It starts no checks of its own, but shows those from the last push to `development`, which must have passed.

## 3. Tag it

The tag starts the build. **Ask**, then:

1. `git fetch origin`, and check that `git show origin/main:package.json` has the right version.
2. `git tag v<version> origin/main`, then `git push origin v<version>`.
3. Follow it with `gh run list --workflow release.yml` and `gh run watch <id> --exit-status`. It checks, builds and makes a draft release.

If it fails, read `gh run view <id> --log-failed`.

- For a failure that has nothing to do with the code, use `gh run rerun <id> --failed`. If a draft was already made, delete it first with `gh release delete v<version>`, or the run stops at it.
- If the code must change, fix it through `development` and `main`. Then, as long as nothing was published, **ask**, and make the tag again:
  1. Look for the version in `gh release list`. If it is there, it must say Draft. Delete it with `gh release delete v<version>`, and repeat until none is left. Deleting only the tag leaves the draft behind, and the rejected installer could be published by mistake.
  2. Delete the tag here and on GitHub, and tag the new commit.
- Never move or reuse the tag of a published release: use the next number.

## 4. Try the draft

- Check that `gh release view v<version>` lists three files: the installer, its `.blockmap` and `latest.yml`. Updates need the last one.
- Rewrite the notes for someone who uses the app: what is new, what is fixed, and any known problem. Show them to the user, then save them with `gh release edit v<version> --notes-file <file>`.
- Have the user download the installer from the draft, install it and try it. The window title must show the new version.
- If the installer has a problem, do not publish it. Go back to "If the code must change" in step 3, which starts by deleting this draft.

## 5. Publish it

**Ask**, then `gh release edit v<version> --draft=false --latest`. Check that `gh release list` shows it as Latest.

Keep older releases and their files. An update downloads only what changed, and may need the `.blockmap` of the version it replaces.

Move what is still open to GitHub issues, delete the release's notes in `docs/tasks/`, and give the user the link.
