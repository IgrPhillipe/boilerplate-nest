---

title: Drop removed files from the role file table
stacks: [nest, next, vite]
breaking: false
---

## What changed

The role file table in `docs/standards.md` no longer lists `failures.ts`, `ready.ts`, `retry.ts`, `flows.ts`, `session.ts`, `setup-db.ts` and the test `database.ts`. The `config.ts` row now says that next's `src/server/auth/config.ts` holds Better Auth's options.

## Why

The boilerplates no longer have these files, so the table named files that a new project never sees. The `config.ts` row described next's file as a config schema, which it isn't.

## Steps

1. Copy the shared files. A project that still has one of these files keeps it and its name, and lists it in its own `docs/conventions.md`.
2. Set `standards.migration` in `package.json` to `"0014"`.

## Check

`pnpm standards` passes.
