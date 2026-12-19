# Standards

The conventions every boilerplate follows, and every project made from one, whatever its framework. The framework's own conventions are in `docs/conventions.md` and `docs/architecture.md`; how tests are written is in `docs/testing.md`. This file is shared: change it in the three boilerplates together (`standards/README.md`).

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

## Git hooks

Husky installs them on `pnpm install`:

- `commit-msg` runs commitlint on the message (see "Commits").
- `pre-push` runs `pnpm check`: the standards check, the lint, the type check and the unit tests.

A hook that fails is fixed, never skipped with `--no-verify`.

## Code

- TypeScript in strict mode, with the shared compiler options in `standards/tsconfig.base.json`.
- Validation uses Zod: environment variables and the data that crosses a boundary (request input, API responses, forms) are Zod schemas, and the type comes from the schema.
- No unused code: unused imports, variables and parameters fail the lint. Prefix a parameter you must accept but don't use with `_`.
- A lint disable comment says why: `// eslint-disable-next-line <rule> -- <reason>`.
- Formatting and import order come from Biome (`standards/biome.base.json`); don't fight them by hand.

## Functions

- Functions are arrow functions assigned to constants: `const toCents = (value: number) => ...`. A `function` declaration fails the lint (`standards/prefer-const-arrow.grit`), except where a framework needs one (generated UI components, decorators, classes).
- One main export per file, named like the file. Files named for their role may export several things: an `index.ts` barrel, `types.ts`, `constants.ts`, a schema file with its schemas and their types, a test fixture.
- Prefer one object parameter once a function takes two or more arguments: `createUser({ name, email, isAdmin: true })`, not `createUser(name, email, true)`. The exceptions:
  - a signature a framework or a well-known API fixes, or that the function mirrors: Nest handlers, guards, pipes, filters and strategies, Zod refinements, query callbacks, a hook shaped like `useState` (`useLocalStorage(key, initialValue)`), a key and its value as in `localStorage.setItem(key, value)`;
  - a value followed by an options object: `toBRL(value, options)`.

## Environment variables

- A Zod schema validates them once, at startup. The app doesn't start when one is missing or invalid, and the error names it.
- One config module (`src/config/`) reads them; the rest of the code imports the parsed, typed values from it and never reads `process.env` or `import.meta.env`.
- `.env.example` lists every variable, with a placeholder value. A new variable goes into the schema, `.env.example` and the table in `docs/conventions.md` in the same change.
- Secrets are never committed. `.env` and `.env.*` are ignored, except `.env.example`, which holds no real value. A secret that reached git is rotated, not only deleted.
- A variable the browser receives (`NEXT_PUBLIC_*`, `VITE_*`) is public: never put a secret in one.

## Errors

- No swallowed errors: never an empty `catch`, or one that only logs and carries on. Catch an error to handle it, to add context (rethrow with `{ cause }`), or to turn it into a boundary error.
- Inside the app, throw errors that say what went wrong in its own terms (not found, conflict, not allowed). At the boundary (an HTTP handler, a server action, a form), one place maps them to a status or a message for the user.
- Clients never get a stack trace, a database message or an internal path: they get a status and a stable message, and the details go to the log.
- Invalid input is the client's error (400 or a form message), never a 500.

## Logs

- Structured: one event per line, JSON in production, with the context in fields (`{ userId, orderId }`) rather than in the message text. Server code logs through the app's logger, not `console`.
- Never log secrets or personal data: passwords, tokens, cookies, `Authorization` headers, whole request bodies, emails, document numbers. Log an id instead.
- Levels: `error` when someone has to act, `warn` for the unexpected that was handled, `info` for lifecycle events (startup, a request, a job), `debug` for development only.

## Testing

What to test and how to write a test is in `docs/testing.md`, the same in every boilerplate. How this stack meets it (runners, the sensitive list, the test app, commands) is in `docs/testing-stack.md`.

## Runtime

- Node is the current active LTS, pinned in `.nvmrc` and `engines`. Move to the new LTS every October, in the three boilerplates together.
- pnpm is the package manager, pinned in `packageManager`.

## Files every boilerplate has

| File                                          | What it holds                                                     |
| --------------------------------------------- | ----------------------------------------------------------------- |
| `AGENTS.md`                                   | Rules for coding agents; its shared block comes from the standard |
| `CLAUDE.md`                                   | Imports `AGENTS.md` for Claude Code                               |
| `docs/standards.md`                           | This file                                                         |
| `docs/testing.md`                             | The test standard                                                 |
| `docs/testing-stack.md`                       | How this stack meets the test standard                            |
| `docs/conventions.md`, `docs/architecture.md` | This stack's conventions and structure                            |
| `standards/`                                  | The shared configs and the check that keeps them shared           |

## Updating a project made from a boilerplate

A project records in `package.json` where it stands: `standards.migration` is the last migration it applied, and `standards.base` the boilerplate commit it last synced from. To take a newer standard:

1. Read the migrations in `standards/migrations/` of the boilerplate of its stack that come after `standards.migration`, and apply them in order, skipping those whose `stacks` don't include it.
2. Copy the shared files (every path in `standards/manifest.json` for its stack) and the manifest itself from that boilerplate.
3. Set `standards.migration` to the last migration applied and `standards.base` to the boilerplate commit, then run `pnpm check`.

A `pnpm standards:pull` script that does steps 2 and 3 is planned; until then, copy by hand.
