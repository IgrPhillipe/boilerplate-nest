---
name: sync-boilerplate
description: Bring a project made from a boilerplate up to its current standard, ending in a pull request. Use when asked to sync, update or upgrade a project from its boilerplate or from the shared standard.
---

Sync a project with the boilerplate it was made from, on a branch of its own, and open a pull request. Never merge it. The project's rules for branches, commits and pull requests apply.

## 1. Prepare

- **The project:** nothing uncommitted. Create a branch from its updated default branch.
- **The boilerplate:** find its checkout (ask where it is) or clone `https://github.com/IgrPhillipe/boilerplate-<stack>`, then update it: `git switch main && git pull --ff-only`. The stack is `standards.stack` in the project's `package.json`. A stack with no boilerplate, such as `expo`, syncs from any of the three.
- A project with `"base": null` in `standards` still looks like a boilerplate. Set `standards.base` to the boilerplate commit it was made from, or `"unknown"`, and commit.

## 2. Pull the shared files

Once, from the boilerplate checkout:

```sh
pnpm standards:pull <project>                  # add --stack <stack> if the project has no "standards" field
```

When it refuses, fix what it names in the project and run it again; don't delete or overwrite anything to get past it. Then, in the project:

- **REPLACED files:** these held the project's own content. Show the user each `git diff <path>`. To keep the project's version, `git checkout -- <path>` and add the path to `standards.exclude`; to keep part of it, move that part somewhere the standard doesn't own.
- **Files no longer shared:** delete the ones the project never changed and nothing uses; ask about the rest.
- Run `node standards/check-standards.mjs`, then commit only the files the pull listed, in one commit, such as `chore: sync the shared standard`. Other files that show up as untracked were hidden by the project's own `.gitignore`: keep that one, as above, before you commit.

## 3. Apply the pending migrations

Take the files in `standards/migrations/` numbered above `standards.migration`, in order. For each one:

1. **Another stack** (its `stacks` don't include the project's; a stack with no boilerplate needs all three listed), or **declined** (noted in `docs/conventions.md`): only advance the number.
2. Otherwise do the steps that touch the project's own code and config. The pull did the rest, so skip the steps that copy shared files or that look for the files the project owns (the REPLACED list covers them); never copy over an excluded file. A file a step names that isn't shared, such as a CI workflow, comes from the boilerplate checkout.
3. Set `standards.migration` to its number and commit: one commit per migration, even when only the number moves.

**Declined:** when the project decided not to take a migration (it keeps another validation library, say), or the user says so now, add one line to the project's `docs/conventions.md`: `Standards migration NNNN is not taken: <reason>.` Then advance the number past it. Ask before declining; later runs read the line and don't bring it up again.

**A step doesn't fit** the project: do what its "What changed" and "Why" ask, in the project's own structure, and say so in the pull request. If you can't tell how, ask.

**A check or test fails:** fix the project's code. Don't edit a shared file or weaken a test to pass. The shared files are already the newest, so a failure may be gone after a later migration; all of them must pass at the end. A shared file the project can't live with goes to `standards.exclude`, with the user's agreement. If it still fails, stop and report: what fails, after which commit, and what you tried.

## 4. Finish

Run the project's own checks and tests (`pnpm check`, its build and end-to-end suite when it has them). Push the branch and open the pull request, listing the files replaced, excluded or left behind, and the migrations applied, skipped and declined. Never merge it.
