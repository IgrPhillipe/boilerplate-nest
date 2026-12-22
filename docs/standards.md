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

## Imports

- One alias, `@/*`, which is `./src/*` in `tsconfig.json`, the bundler and the test runner: the config is imported from `"@/config"`. The three boilerplates use it for every import that leaves the current folder, so a file keeps its imports when it moves and an import reads the same from anywhere.
- `./` is for a file next to it or a folder's barrel (`./index.ts`). `../` (also `./../`) is forbidden, and so is a per-folder alias (`@lib`, `@features`, `@common`). ESLint fails on both: `no-restricted-imports` for `import` and `export ... from` (`IMPORT_PATTERNS` in `standards/eslint.base.mjs`), and `no-restricted-syntax` for `import()`, `import("...")` types, `require` and the module path of `vi.mock`, `vi.doMock`, `vi.importActual` and the like (`IMPORT_SYNTAX`), in app code, specs and journeys. A rule of your own spreads both, because in flat config the last one wins. A path built at run time (a template or a variable) is not checked: review it.
- Generated code (the Prisma client, shadcn's `components/ui/`, `routeTree.gen.ts`) keeps what its generator writes.
- Biome sorts the imports (`standards/biome.base.json`): packages, then `@/` imports, then `./` ones.

## Naming

| What                                                         | Case                                    | Example                                                 |
| ------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------- |
| Variables, functions and methods                             | camelCase                               | `pageCount`, `getUsers`, `toCents`                      |
| Types, interfaces, classes and React components              | PascalCase                              | `UserRecord`, `UsersService`, `HomePage`                |
| Constants: fixed values at module level, DI tokens           | UPPER_SNAKE_CASE                        | `MAX_PAGE_SIZE`, `USERS_REPOSITORY`                     |
| Exported config objects, endpoint maps, enums and decorators | PascalCase                              | `AppConfig`, `UsersEndpoints`, `Role`, `Public`         |
| Zod schemas                                                  | camelCase ending in `Schema`            | `userSchema`, `createUserSchema`                        |
| Files in `src/`                                              | as the framework's generator names them | `users.service.ts` (nest), `HomePage.tsx` (next, vite)  |
| Folders and route files that become URLs                     | kebab-case                              | `sign-in/page.tsx`, `routes/about-us.tsx`               |
| Files outside `src/` (root configs, `standards/`)            | kebab-case                              | `vite.config.ts`, `check-standards.mjs`                 |
| Generated code                                               | as the generator writes it              | shadcn's `components/ui/button.tsx`, `routeTree.gen.ts` |

Files follow each framework's generator:

- nest: kebab-case, then `.` and the type, as `nest generate` writes them: `users.service.ts`, `jwt-auth.guard.ts`, `create-user.schema.ts`.
- next and vite: a file is named after what it exports, in the case of the export: `HomePage.tsx`, `useZodForm.ts`, `parseCents.ts`.

A file has one main export, named like the file. A file that holds a small pair or group of related functions is named after what they share, not after one of them: `storedValue.ts` (next, vite) holds `readStoredValue` and `writeStoredValue`. A role file is named for what it holds in its folder instead, and may export several things. These are the role names in use:

| Role file                                                                                        | Holds                                                                                                                                                                           | Stacks           |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `index.ts`                                                                                       | a barrel of its folder, or the entry of a module (next's `src/server/auth/`, `db/`, `trpc/`)                                                                                    | nest, next, vite |
| `<name>.schema.ts`                                                                               | a schema, the schemas it builds on and their inferred types                                                                                                                     | nest, next, vite |
| `config.ts`                                                                                      | a config schema and its parsed values (`src/config/`; next's `src/server/auth/`)                                                                                                | nest, next, vite |
| `client.ts`, `server.ts`                                                                         | the browser and server config (`src/config/`)                                                                                                                                   | next             |
| `types.ts`, `endpoints.ts`, `requests.ts`, `query-keys.ts`                                       | a service's types, paths, request functions and TanStack Query keys                                                                                                             | next, vite       |
| `factories.ts`, `handlers.ts`                                                                    | a service's fake responses and MSW handlers (`mocks/`)                                                                                                                          | next, vite       |
| `constants.ts`, `primitives.ts`                                                                  | the messages and Zod primitives of `features/shared/schemas/`                                                                                                                   | next, vite       |
| `browser.ts`, `failures.ts`                                                                      | the MSW worker and the failures a journey can ask for (`src/mocks/`)                                                                                                            | next, vite       |
| `utils.ts`                                                                                       | shadcn's `cn` (`src/lib/`)                                                                                                                                                      | next, vite       |
| `ready.ts`                                                                                       | the wait for the mock worker (`src/mocks/`)                                                                                                                                     | next             |
| `startup.ts`                                                                                     | the check that stops a server with an invalid environment (`src/config/`)                                                                                                       | next             |
| `trpc.ts`, `retry.ts`                                                                            | a library set up for the app and the retry rules (`src/lib/`)                                                                                                                   | next             |
| `actions.ts`, `flows.ts`, `session.ts`, `context.ts`, `routers/app.ts`                           | Better Auth's server actions, flows and session helpers; tRPC's context and app router                                                                                          | next             |
| `<entity>.types.ts`, `<entity>.record.ts`                                                        | a repository's types and the stored record                                                                                                                                      | nest             |
| `main.ts`, `main.tsx`, `seed.ts`, `proxy.ts`, `instrumentation.ts`                               | the app's entry point (nest's `src/main.ts`, vite's `src/main.tsx`), nest's database seed, Next.js's request proxy (`src/proxy.ts`) and startup hook (`src/instrumentation.ts`) | nest, next, vite |
| `setup.ts` (nest), `setup-db.ts` (next), `setup-clock.ts` (vite), `global-setup.ts` (nest, next) | the test runners' setup files (`src/tests/`)                                                                                                                                    | nest, next, vite |
| `e2e/app.ts`, `database.ts` (next), `fixtures/<topic>.ts`                                        | the test app, the test databases and the test fixtures (`src/tests/`)                                                                                                           | nest, next, vite |

next has no service and no `<name>.schema.ts` file yet: it takes these names with its first one.

Biome's `useFilenamingConvention` checks the case of every file name: kebab-case unless a folder says otherwise (`standards/biome.base.json`), with one override per folder in each stack's `biome.json`, listed in its `docs/conventions.md`. It checks only the case: that a file is named after its export is checked in review.

## Functions

- Functions are arrow functions assigned to constants: `const toCents = (value: number) => ...`. A `function` declaration fails the lint (`standards/prefer-const-arrow.grit`), except where a framework needs one (generated UI components, decorators, classes).
- One main export per file, named like the file, except the role files listed in "Naming".
- Prefer one object parameter once a function takes two or more arguments: `createUser({ name, email, isAdmin: true })`, not `createUser(name, email, true)`. The exceptions:
  - a signature a framework or a well-known API fixes, or that the function mirrors: Nest handlers, guards, pipes, filters and strategies, Zod refinements, query callbacks, a hook shaped like `useState` (`useLocalStorage(key, initialValue)`), a key and its value as in `localStorage.setItem(key, value)`;
  - a value followed by an options object: `toBRL(value, options)`.

## Environment variables

- A Zod schema validates them when the app starts or first loads its config (Next.js validates the public variables on the first import of `src/config/`, and the server ones when a production server starts or on first use). A missing or invalid variable stops the app with an error that names it.
- Every variable the app uses is in the schema, even one a library reads by itself; such an entry only validates it.
- One config module (`src/config/`) reads them; the rest of `src/` imports the parsed, typed values from it. Two exceptions: values the framework provides (`process.env.NODE_ENV`, `import.meta.env.DEV`, `import.meta.env.MODE`) may be read directly, and a CLI script such as the seed passes `process.env` to a validator of the config module. Tool configs at the root (Prisma, Vitest, Playwright) read what they need.
- `.env.example` lists every variable, with a placeholder value. A new variable goes into the schema, `.env.example` and the table in `docs/conventions.md` in the same change.
- Secrets are never committed. `.env` and `.env.*` are ignored, except the examples (`.env.example`, `.env.*.example`), which hold no real value. A secret that reached git is rotated, not only deleted.
- A variable the browser receives (`NEXT_PUBLIC_*`, `VITE_*`) is public: never put a secret in one.

## Errors

- No swallowed errors: never an empty `catch`. Catch an error to handle it (a fallback value counts), to add context (rethrow with `{ cause }`), or to turn it into a boundary error. Logging it and carrying on is fine only when carrying on is intended.
- Throw typed errors that say what went wrong (not found, conflict, not allowed); in Nest these are its HTTP exceptions. Errors from outside the app (the database, another service) are mapped to them in one place at the boundary, as nest's `AllExceptionsFilter` maps Prisma errors to 404 and 409.
- Clients never get a stack trace, a database message or an internal path: they get a status and a stable message, and the details go to the log.
- Invalid input is the client's error (400 or a form message), never a 500.

## Logs

- Structured: one event per line, JSON in production, with the context in fields (`{ userId, orderId }`) rather than in the message text. Server code logs through the app's logger, not `console`.
- Never log secrets or personal data: passwords, tokens, cookies, whole request bodies, emails, document numbers. Log an id instead. A request logger redacts the `Authorization`, `Cookie` and `Set-Cookie` headers.
- Levels: `error` when someone has to act, `warn` for the unexpected that was handled, `info` for lifecycle events (startup, a request, a job), `debug` for development only.
- A CLI script, such as the seed, may print to the console for the person running it, but never a secret.

## Testing

What to test and how to write a test is in `docs/testing.md`, the same in every boilerplate. How this stack meets it (runners, the sensitive list, the test app, commands) is in `docs/testing-stack.md`.

## CI

Besides each stack's type check, lint, tests and build, the CI of every project checks three things:

- **Known advisories:** `pnpm audit --prod --audit-level=high`, in a job of its own (`audit`), so a new advisory is told apart from a broken change. It can turn red with no change of yours: fix it in a pull request of its own, by updating the package or, when its parent doesn't allow the patched version yet, with an entry in `overrides` in `pnpm-workspace.yaml`, as narrow as possible and with a comment naming the advisory and when it can go. Ignore an advisory only when no version fixes it, and say so in the pull request.
- **Migration drift** (projects with a Prisma schema): `pnpm db:drift` fails when the schema and the migrations differ. Prisma applies the migrations to the database of `SHADOW_DATABASE_URL` and wipes it, and so does `pnpm db:migrate` when the variable is set: give it an empty one of its own, never one that holds data. It doesn't see SQL that Prisma doesn't model, such as a `CHECK` constraint.
- **Pinned actions:** every `uses:` in a workflow names a full commit SHA (a Docker image, its digest), with the version in a comment, which Dependabot keeps current. The `Standards` workflow fails on any other form.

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

1. List the files the project owns in `standards.exclude`, before copying anything: the copy would overwrite them. `standards.base` has to be set for this (`standards/README.md`).
2. Read the migrations in `standards/migrations/` of the boilerplate of its stack that come after `standards.migration`, and apply them in order, skipping those whose `stacks` don't include it.
3. Copy the shared files (every path in `standards/manifest.json` for its stack, except the excluded ones) and the manifest itself from that boilerplate. From an entry with `"block": true`, copy only its shared block.
4. Set `standards.migration` to the last migration applied and `standards.base` to the boilerplate commit, then run `pnpm check`.

A project with a stack of its own, one with no boilerplate, takes them from any of the three: it copies only the files whose `stacks` include `nest`, `next` and `vite`, and applies only the migrations whose `stacks` include all three.

Steps 3 and 4 are done by hand.
