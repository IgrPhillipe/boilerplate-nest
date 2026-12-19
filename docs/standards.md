# Standards

The conventions every boilerplate follows, whatever its framework. The framework's own conventions are in `docs/conventions.md` and `docs/architecture.md`; how tests are written is in `docs/testing.md`. This file is shared: change it in the three boilerplates together (`standards/README.md`).

## Language

Everything in the repository is in English: code, comments, docs, commit messages and pull requests. Text the app shows its users may be in any language.

## Commits

- Conventional Commits: `type(scope): summary`; the scope is optional.
- Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert.
- A breaking change has `!` before the colon: `feat(api)!: drop the v1 endpoint`.
- The subject is at most 72 characters (ideally under 50), imperative, starts in lowercase and has no trailing period.
- Subject only: no body and no trailer.
- One logical change per commit.
- The `commit-msg` hook runs commitlint with `commitlint.config.mjs`, and CI runs it again over every commit of a pull request. When it rejects a message, fix the message; never use `--no-verify`.

## Pull requests

- The title follows the commit rules; the description follows `.github/pull_request_template.md`.
- `pnpm check` runs before every push (`.husky/pre-push`) and in CI.
- A change to a shared file goes to the three boilerplates in pull requests with the same branch name, merged together, and adds a migration in `standards/migrations/` saying how a project takes it.

## Code

- TypeScript in strict mode, with the shared compiler options in `standards/tsconfig.base.json`.
- Validation uses Zod: environment variables and the data that crosses a boundary (request input, API responses, forms) are Zod schemas, and the type comes from the schema.
- Functions are arrow functions assigned to constants, except where a framework needs a declaration (generated UI components, decorators, classes).
- No unused code: unused imports, variables and parameters fail the lint. Prefix a parameter you must accept but don't use with `_`.
- A lint disable comment says why: `// eslint-disable-next-line <rule> -- <reason>`.
- Formatting and import order come from Biome (`standards/biome.base.json`); don't fight them by hand.

## Runtime

- Node is the current active LTS, pinned in `.nvmrc` and `engines`. Move to the new LTS every October, in the three boilerplates together.
- pnpm is the package manager, pinned in `packageManager`.

## Files every boilerplate has

| File                                          | What it holds                                                     |
| --------------------------------------------- | ----------------------------------------------------------------- |
| `AGENTS.md`                                   | Rules for coding agents; its shared block comes from the standard |
| `docs/standards.md`                           | This file                                                         |
| `docs/testing.md`                             | The test standard                                                 |
| `docs/testing-stack.md`                       | How this stack meets the test standard                            |
| `docs/conventions.md`, `docs/architecture.md` | This stack's conventions and structure                            |
| `standards/`                                  | The shared configs and the check that keeps them shared           |
