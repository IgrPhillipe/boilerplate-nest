# Testing in this stack

How this repository meets [`testing.md`](testing.md). It is a NestJS 12 API with Prisma 7 and Postgres. The API has no browser, so there are no journeys: the tests are contracts (Vitest and Supertest against a real test database) and rules (Vitest, no database). Vitest runs both as two projects, `unit` and `e2e`, in `vitest.config.mts`.

## 1. Kinds and runners

| Kind     | Runner                           | File                                | Runs                                   |
| -------- | -------------------------------- | ----------------------------------- | -------------------------------------- |
| Contract | Vitest project `e2e` + Supertest | `src/tests/e2e/<module>.e2e.ts`     | `pnpm test:e2e`, and in CI (`e2e` job) |
| Rule     | Vitest project `unit`            | `<file>.spec.ts` next to the source | `pnpm test`, and in CI (`ci` job)      |

A contract test boots the real `AppModule` with the same setup as `main.ts` (`configureApp`), so pipes, guards, filters and Prisma run as in production. Journey and content tests aren't used here.

## 2. How each rule is met

| Rule       | Mechanism                                                                                                                                                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clock      | `src/tests/setup.ts`, a setup file of both projects, calls `vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true })` in `beforeEach` and `vi.useRealTimers()` in `afterEach`. Only `Date` is faked and it ticks. A test about expiry calls `vi.setSystemTime`. |
| Time zone  | The same setup file sets `process.env.TZ = TIME_ZONE` (`America/Sao_Paulo`, from `src/tests/fixtures/clock.ts`) before any test, in both projects. The app under test runs in the same process. Postgres keeps UTC.                                                              |
| Network    | Contract tests reach only the Postgres database `<DB_NAME>_e2e`, which `src/tests/e2e/global-setup.ts` migrates with `prisma migrate deploy`. The app has no outside service today; when it gets one, a test replaces it with `createTestApp({ override })`.                     |
| Storage    | `reset(t)` in `beforeEach` truncates every table except `_prisma_migrations` (`TRUNCATE ... RESTART IDENTITY CASCADE`) and clears the failed login counts. The test builds its rows with `createUser` or the API.                                                                |
| API errors | —  There is no browser. A contract test sends the bad input itself (wrong password, malformed email, expired token) and reads the real error response.                                                                                                                           |
| Session    | —  The API has no browser session. A token comes from `POST /auth/login` (`login`, `signIn`) for a fixture user, and an expired or forged token is built in the test.                                                                                                            |
| Retries    | `retry: 0` in `vitest.config.mts`.                                                                                                                                                                                                                                               |
| Parallel   | Rule test files run in parallel. The `e2e` project sets `fileParallelism: false`, because the files share one database. Tests in a file don't depend on each other's order.                                                                                                      |

## 3. The test app

`src/tests/e2e/app.ts`:

- `createTestApp({ override, env })` boots `AppModule` with `configureApp` and returns `{ app, prisma, api, close }`. `api()` is a fresh Supertest request. `override` is a list of `{ provide, useValue }` that replace providers, for outside services. `env` changes validated variables for this app only, such as `{ TRUST_PROXY_HOPS: 1 }`.
- `createLimitedTestApp(limit)` is `createTestApp` with `limit` failed logins per address (`LOGIN_FAILURE_LIMIT_PER_IP`). The limit per email and address is a constant, `LOGIN_FAILURE_LIMIT`, and is the same in every test app.
- `reset(t)` empties every table except `_prisma_migrations`, with its sequences, and clears the failed login counts. Table names come from the database, so a new model needs no change.
- `login(t, email)` calls `POST /auth/login` and returns the token pair. `signIn(t, { email, role })` creates a user and logs them in; it returns `{ id, token }`.
- `listControllers(t)` returns every controller the app registered. `validation.e2e.ts` runs `findUnvalidatedParams` and `findUnserializedHandlers` on them, so a `@Body`, `@Query` or `@Param` without a Zod schema (the global pipe would answer it with a 500), or a route that sends a body without `@SerializeOptions({ schema })`, fails the suite. A 204 route sends no body and needs no schema.

`src/tests/fixtures/`:

- `clock.ts` exports `NOW` and `TIME_ZONE`.
- `users.ts` has `TEST_PASSWORD`, `createUser(prisma, data)` (saves a user with that password), `buildUserRecord` and `buildActor` for rule tests.
- `env.ts` has `buildEnv`, a valid environment for `validateEnv`.
- `postgres-proxy.ts` has `startPostgresProxy(databaseUrl)`, a TCP proxy that a test puts between the app and the database, to `stop()` it, or make it `hang()` and `resume()`, without touching the container. `connections()` counts the ones it accepted and the ones open now.

The e2e project sets `NODE_ENV=test`, a fixed `JWT_ACCESS_EXPIRES_IN`, `TRUST_PROXY_HOPS=0` and a high `LOGIN_FAILURE_LIMIT_PER_IP`, which only the login limit tests lower. A test that sends requests in parallel calls `t.app.listen(0)` first: otherwise Supertest opens a server per request and drops some. It also empties `DATABASE_URL`, `DB_SSL_MODE` and `DB_SSL_CA`: the tests wipe their database, so they only connect to `<DB_NAME>_e2e` through `DB_*`.

**Timestamps and the fake clock.** Prisma fills `createdAt` (`@default(now())`) and `updatedAt` (`@updatedAt`) in the client, from `Date`, like the `deletedAt` the app sets. All of them start at `NOW` and tick forward, so a test checks them against a range from `NOW`, never for equality. Only raw SQL or a `dbgenerated()` default uses the Postgres clock. `beforeAll` (booting the app, and any data built there) runs before the clock is fixed, on the real date.

## 4. Commands and CI

| Command              | Runs here                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`          | Rule tests (project `unit`, `src/**/*.spec.ts`). No database.                                                           |
| `pnpm test:coverage` | Both projects with a coverage report. Needs the database: run `pnpm db:up` first.                                       |
| `pnpm test:e2e`      | Contract tests (project `e2e`, `src/tests/e2e/*.e2e.ts`). Needs the database: `pnpm db:up`.                             |
| `pnpm check`         | `pnpm standards` (shared files), `pnpm lint` (Biome and ESLint), `pnpm type-check` and `pnpm test` (the pre-push hook). |

CI (`.github/workflows/ci.yml`) has three jobs on every PR. `ci` runs `pnpm standards`, type-check, lint, `pnpm test`, the build and `pnpm openapi:check`. `e2e` starts a Postgres service and runs `pnpm test:e2e`. `docker` builds the image and starts it with an empty Postgres on a network with no way out, waits for `GET /health/ready` and the health check, and fails unless `docker stop` ends it with exit code 0.

## 5. Enforcement

What tools check of `testing.md`:

| Item                                 | Rule or setting                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test files of 200 lines at most      | `max-lines` in `standards/eslint.tests.mjs`, 200 lines without blank lines and comments. The files that were longer are listed in `eslint.config.mjs`, a list that only shrinks.                              |
| `test`, never `it`                   | `vitest/consistent-test-it` (`fn: "test"`, `withinDescribe: "test"`), `eslint.config.mjs`                                                                                                                     |
| Lowercase titles, no banned words    | `vitest/valid-title`: `mustMatch` `^[^A-Z]` on tests, and `disallowedWords` `should`, `works`, `correctly`, `properly`, `test`                                                                                |
| No focused tests                     | `vitest/no-focused-tests`                                                                                                                                                                                     |
| A skip needs a reason                | `vitest/no-disabled-tests` flags every skip, and `@eslint-community/eslint-comments/require-description` makes the disable comment say why                                                                    |
| No conditions or `try` in a test     | `vitest/no-conditional-in-test`, and `no-restricted-syntax` for a `try` inside `test(...)`, `test.each(...)(...)` and `test.concurrent(...)`. Loops are left to review.                                       |
| No fixed waits                       | `no-restricted-globals` for `setTimeout` and `setInterval`, `no-restricted-properties` for them on `window` and `globalThis`; `no-restricted-imports` for `timers`, `timers/promises` and their `node:` forms |
| Every test asserts                   | `vitest/expect-expect`                                                                                                                                                                                        |
| Each runner picks only its own files | `unit` includes `src/**/*.spec.ts`; `e2e` includes `src/tests/e2e/*.e2e.ts`, so a nested folder isn't picked up                                                                                               |
| No globals                           | Vitest `globals` is off (the default) and `tsconfig.json` has no `vitest/globals` types                                                                                                                       |
| No retries                           | `retry: 0`                                                                                                                                                                                                    |
| Runs in `TIME_ZONE`                  | `process.env.TZ` in `src/tests/setup.ts`, with `clock.spec.ts`                                                                                                                                                |

The ESLint block covers `src/**/*.spec.ts` and `src/tests/**/*.ts`. The bans apply to test bodies only; helpers in `src/tests/` may loop.
