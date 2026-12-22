---

title: Common CI
stacks: [nest, next, vite]
breaking: true
---

## What changed

- The CI of each boilerplate runs `pnpm audit --prod --audit-level=high` in a job of its own.
- nest and next check migration drift with `pnpm db:drift`, and override the `effect` and `mysql2` versions Prisma 7.10.1 asks for.
- Every action is pinned by its commit SHA, and the `Standards` workflow fails on one that isn't.
- `docs/standards.md` has a "CI" section and says when Next.js validates its environment. `src/tests/standards.spec.ts` covers a shared block with text around it.

## Why

A schema changed without a migration reached `main` unnoticed, so did a dependency with a known flaw, and a tag of an action can be moved to other code.

## Steps

1. Copy every shared file of your stack, `standards/manifest.json` and `.github/workflows/standards.yml`. Without the workflow of the boilerplate, add its `pinned-actions` job to yours.
2. Replace every `uses:` tag in your workflows with the commit SHA and the exact version, such as `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`. Take the SHA from the action's own repository: `gh api repos/<owner>/<repo>/commits/<tag> --jq .sha`.
3. Add the `audit` job of the boilerplate's `.github/workflows/ci.yml` to yours, and run `pnpm audit --prod --audit-level=high`.
4. **Projects with Prisma (nest, next):** if it names `effect`, `cross-spawn` or `mysql2` under `prisma`, copy the `overrides` of the boilerplate's `pnpm-workspace.yaml`, with your Prisma version in their keys, then run `pnpm install` and `pnpm update cross-spawn`. Check that `pnpm db:generate`, the migrations and your seed still run. An `overrides` list of your own stays.
5. **Projects with Prisma (nest, next):** add the `db:drift` script to `package.json`, with your schema and migrations paths, and `shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined` to the `datasource` of `prisma.config.ts`. Add `SHADOW_DATABASE_URL` to `.env.example`, and to the CI job that has a Postgres the step that creates the `shadow` database and runs `pnpm db:drift`.
6. **Projects with Prisma (nest, next):** run `pnpm db:drift` with `SHADOW_DATABASE_URL` pointing at an empty database of its own: Prisma wipes it, so never one that holds data. A difference already there needs a migration (`pnpm db:migrate`).
7. Set `standards.migration` in `package.json` to `"0010"`.

When `audit` turns red on a change that didn't cause it, don't fix it in that change: open a pull request that updates or overrides the package (`docs/standards.md`, "CI"), merge it, then update the first one.

## Check

`pnpm check` passes, `pnpm audit --prod --audit-level=high` finds nothing, `pnpm db:drift` says "No difference detected" (nest and next), and the CI of a pull request is green.
