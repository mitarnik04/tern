---
name: release
description: Publish a new Tern release end to end (version bump, tag, GitHub Actions build, GitHub release with notes). Use whenever the user asks for a release, e.g. "release", "mach ein Release", "neue Version veröffentlichen", "publish a new version", "ship 1.2.0".
---

# Releasing Tern

The user asking for a release is the permission for exactly the steps below: the version-bump commit,
pushing `master`, creating and pushing the tag, and editing the release notes. Nothing else: no other
commits, no force pushes, no deleting or moving tags or releases, no changes to repository settings.
Anything outside this list needs its own explicit yes.

How it works: pushing a `v*` tag starts `.github/workflows/release.yml`, which builds the installer on
`windows-latest` and publishes it with `latest.yml` as a GitHub release. Installed copies find it on their
next update check and show the "Install update" chip. Only the owner can push `v*` tags (tag ruleset).

## Steps

1. **Check the state.**
   - `git status`, `git branch --show-current` (must be `master`), `git fetch origin` and compare with
     `origin/master`. If behind, stop and say so.
   - Uncommitted changes: list them and ask whether they should go into this release. Committing them is
     a separate permission. Never sweep them into the version-bump commit silently.
   - `git log --oneline <last tag>..HEAD`: if nothing changed since the last tag, say so and stop.

2. **Pick the version.** Use the version the user named. Otherwise:
   - patch: fixes and small polish (the default),
   - minor: new features,
   - major: only when the user asks.

   State the choice in one line, together with the commits it covers.

3. **Check that it builds** before anything is tagged:
   - `node --check main.js && node --check preload.js && for f in src/*.js shell/*.js; do node --check "$f"; done`
   - `npm run dist`, which builds the installer locally into `dist/` without publishing. If it fails, fix
     the cause or report it. Don't tag a build that fails.

4. **Bump, commit, tag.**
   - `npm version <x.y.z|patch|minor|major> --no-git-tag-version` updates `package.json` and
     `package-lock.json`.
   - Commit only those two files, with the message `Release vX.Y.Z` and the attribution lines from the
     system reminder (Co-Authored-By / Claude-Session).
   - `git tag vX.Y.Z`

5. **Push.** First `git push origin master`, then `git push origin vX.Y.Z`. The tag push starts the
   workflow.

6. **Watch the build.**
   - Find the run with `gh run list -R mitarnik04/tern --limit 3`, then
     `gh run watch <id> -R mitarnik04/tern --exit-status`. Run it in the background; a build takes about
     5 minutes.
   - If it fails, read `gh run view <id> --log-failed` and report the cause. Retrying means a new patch
     version, because tags are never moved or deleted without asking.

7. **Check and annotate the release.**
   - `gh release view vX.Y.Z -R mitarnik04/tern --json assets,url,isDraft`. It must contain
     `Tern-Setup-X.Y.Z.exe`, its `.blockmap` and `latest.yml`, and must not be a draft.
   - Write short English release notes from the commits since the previous tag: what's new, what's
     fixed, in user terms, no commit hashes. Set them with
     `gh release edit vX.Y.Z -R mitarnik04/tern --notes-file <file>` (write the file in the scratchpad).

8. **Report** in the user's language: the version, the release URL, and that installed copies show the
   update chip on their next check (on start and every 4 hours).
