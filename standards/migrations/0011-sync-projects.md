---

title: Sync projects
stacks: [nest, next, vite]
breaking: false
---

## What changed

- `standards/pull-standards.mjs` copies the shared files of a boilerplate into a project made from it. `pnpm standards:pull <project>` runs it from the boilerplate checkout.
- The `sync-boilerplate` skill runs it, applies the pending migrations and opens a pull request.
- `AGENTS.md`, `docs/standards.md`, `standards/README.md` and `src/tests/standards.spec.ts` cover them.

## Why

Copying the shared files by hand is slow and can overwrite the project's own work.

## Steps

1. From an updated boilerplate checkout, run `pnpm standards:pull <project>` (with `--stack <stack>` if the project has no `standards` field). It copies the script, the skill, its link in `.claude/skills/` and the manifest, with every other shared file.
2. Set `standards.migration` to `"0011"` once the migrations before it are applied.

## Check

`pnpm standards` passes in the project, and running the pull again after committing says there is nothing to change.
