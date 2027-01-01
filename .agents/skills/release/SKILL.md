---
name: release
description: Releases a new version of agent-manager, from the version number to the published GitHub release. Use when the user asks to release, tag or publish a version of this repo.
---

# Release a version

Installed apps will offer each published release as an update, so ask the user before each step marked **Ask**. A yes to one is not a yes to the next.

Commit format is in `AGENTS.md`. How versions are numbered is in `docs/DECISIONS.md`.

## 1. Choose the version and write its notes

- List what is new: `git log --first-parent --oneline <last tag>..development`.
- Suggest the number and say why. **Ask.**
- On a branch `chore/release-<version>`, run `npm version <version> --no-git-tag-version`, which also updates `package-lock.json`.
- Write the notes in `docs/releases/<version>.md`, for someone who uses the app: what is new, what is fixed, how to install or update, and any known problem. The newest file there shows the form. Show them to the user.
- Commit both as `chore: release <version>`, and take it into `development` with the `open-pr` skill. That PR also tries out the build of the installer.

## 2. Bring it into `main`

- **Ask** whether `development` is tested well enough, and say that the merge builds a draft release. Show what is still open in `docs/MANUAL_TESTS.md`.
- Open the PR from `development` into `main` with the `open-pr` skill, and merge it when the user says so. It starts no checks of its own, but shows those from the last push to `development`, which must have passed.

## 3. Follow the build

The merge starts it. Find it with `gh run list --workflow release.yml --branch main`, and follow it with `gh run watch <id> --exit-status`. It checks, builds and makes a draft release with the notes. If the version is already published, it says so and builds nothing.

If it fails, read `gh run view <id> --log-failed`.

- For a failure that has nothing to do with the code, use `gh run rerun <id> --failed`.
- If the code must change, fix it through `development` and `main`, with the same version. That merge builds again and replaces the draft.
- If GitHub refuses to make the draft because the workflow files on `main` and `development` differ, bring them in line, then run the job again.

## 4. Try the draft

- Check that `gh release view v<version>` lists three files: the installer, its `.blockmap` and `latest.yml`. Updates need the last one.
- Have the user download the installer from the draft, install it and try it. The window title must show the new version.
- If something is wrong, do not publish it. Go back to "If the code must change" in step 3. That also goes for the notes, because a draft built again takes them from the file.

## 5. Publish it

**Ask**, then:

1. Check that `gh release view v<version> --json isDraft,targetCommitish` says it is a draft of the commit that `git rev-parse origin/main` shows after a fetch.
2. `gh release edit v<version> --draft=false --latest`. This also creates the tag.
3. Check that `gh release list` shows it as Latest, then `git fetch --tags origin`.

Never move or reuse the tag of a published release: use the next number. Keep older releases and their files. An update downloads only what changed, and may need the `.blockmap` of the version it replaces.

Move what is still open to GitHub issues, delete the release's notes in `docs/tasks/`, and give the user the link.
