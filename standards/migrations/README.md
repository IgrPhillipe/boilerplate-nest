# Migrations

One file per change to the standard, saying how a project made from a boilerplate takes it. They are applied in order, and a project's `package.json` records the last one it applied in `standards.migration` (`"0000"` before the first).

## When to add one

Every pull request that changes a shared file (anything in `standards/manifest.json` outside this folder) adds a migration; the `Standards` workflow fails without one. A change that asks nothing of a project, such as a reworded doc, still gets a short one with `breaking: false` and "Copy the shared files" as its only step, so the list doubles as the changelog.

## Format

`NNNN-short-title.md`, numbered from `0001` with no gaps:

```md
---

title: Move to Node 26
stacks: [nest, next, vite]
breaking: true
---

## What changed

## Why

## Steps

## Check
```

- `stacks`: the stacks it applies to; a project of another stack skips it.
- `breaking`: `true` when a project has to do more than copy the shared files.
- **Steps**: what to change in a project, in order, concrete enough to follow without reading the pull request.
- **Check**: how to confirm it worked, such as `pnpm check` and the commands that prove the change.

A migration is shared and hashed like the other shared files: once merged, it doesn't change. A correction is a new migration.

## The package.json fields

- `standards.migration`: the last migration applied; in a boilerplate, the newest one.
- `standards.base`: the boilerplate commit the project last synced its shared files from; `null` in the boilerplates themselves.
