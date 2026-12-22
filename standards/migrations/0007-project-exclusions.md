---

title: Let a project exclude shared files and use its own stack
stacks: [nest, next, vite]
breaking: true
---

## What changed

- `standards.exclude` in `package.json` lists the shared files a project doesn't use or has made its own. The check skips them and prints the list, and `pnpm standards:update` leaves their hashes alone.
- `standards.stack` can name a stack with no boilerplate, such as `expo`. The check then covers only the files that `nest`, `next` and `vite` all share, and says so.
- `src/tests/standards.spec.ts`, a new shared file, tests the check script in `pnpm test`.

## Why

A project could only own a file by rewriting its hash in the manifest, which the next sync overwrote, and a project of another stack couldn't run the check at all.

## Steps

1. Copy the shared files, including `src/tests/standards.spec.ts`, `standards/migrations/0007-project-exclusions.md` and `standards/manifest.json`, and set `standards.migration` in `package.json` to `"0007"`.
2. In a `vite` project, `tsconfig.app.json` has no Node types, so move the new test to the Node project: add `"src/tests/standards.spec.ts"` to the `exclude` of `tsconfig.app.json` and to the `include` of `tsconfig.node.json`.
3. If the project owns a shared file it had accepted with `pnpm standards:update`, keep its own version and add its path to `standards.exclude` (`standards/README.md`).

## Check

`pnpm check` passes, and `pnpm standards` prints the excluded paths when there are any.
