# Testing in this stack

How this repository meets [`testing.md`](testing.md). It is a NestJS 12 API with Prisma 7 and Postgres. The API has no browser, so there are no journeys: the tests are contracts (Vitest and Supertest against a real test database) and rules (Vitest, no database). Vitest runs both as two projects, `unit` and `e2e`, in `vitest.config.mts`.

## 1. Kinds and runners

| Kind     | Runner                           | File                                | Runs                                   |
| -------- | -------------------------------- | ----------------------------------- | -------------------------------------- |
| Contract | Vitest project `e2e` + Supertest | `src/tests/e2e/<module>.e2e.ts`     | `pnpm test:e2e`, and in CI (`e2e` job) |
| Rule     | Vitest project `unit`            | `<file>.spec.ts` next to the source | `pnpm test`, and in CI (`ci` job)      |

A contract test boots the real `AppModule` with the same setup as `main.ts` (`configureApp`), so pipes, guards, filters and Prisma run as in production. Journey and content tests aren't used here.

## 2. Sensitive modules

Rule tests are only for these. Each file in them keeps 90% line and branch coverage on its own (`perFile: true` in `vitest.config.mts`).

| Area                         | Paths                                                                                                                    | Threshold glob                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Auth and permissions, tokens | `src/modules/auth/**` (service, guards, strategies, controller)                                                          | `src/modules/auth/**`                |
| Permission rules, hashing    | `src/modules/users/users.service.ts`                                                                                     | `src/modules/users/users.service.ts` |
| Input validation (requests)  | `src/common/pipes/**` (validation pipe, schema guard), `src/common/errors/**` (field codes)                              | the same two globs                   |
| Input validation (env)       | `src/config/config.ts` (environment schema)                                                                              | none yet, see section 9              |
| Error responses              | `src/common/filters/**` (error body, masked 500, log, Prisma error to HTTP)                                              | `src/common/filters/**`              |
| Stored form of an email      | `src/common/utils/**` (`normalizeEmail`)                                                                                 | `src/common/utils/**`                |
| Rate limits                  | The failed login limit: `login-attempts.service.ts`, `failure-counter.ts` and `client-network.ts` in `src/modules/auth/` | covered by `auth/**`                 |
| Secrets in logs              | `src/app.logger.ts` (credential headers redacted)                                                                        | none yet, see section 9              |
| Migrations on start          | `scripts/docker-start.sh`                                                                                                | none: a shell script                 |

An app adds its own domain rules (prices, stock, grades) to this table and to the thresholds in the same PR.

## 3. How each rule is met

| Rule       | Mechanism                                                                                                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clock      | `src/tests/setup.ts`, a setup file of both projects, calls `vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true })` in `beforeEach` and `vi.useRealTimers()` in `afterEach`. Only `Date` is faked and it ticks. A test about expiry calls `vi.setSystemTime`. `src/tests/fixtures/clock.spec.ts` checks it. |
| Time zone  | The same setup file sets `process.env.TZ = TIME_ZONE` (`America/Sao_Paulo`, from `src/tests/fixtures/clock.ts`) before any test, in both projects. The app under test runs in the same process. Postgres keeps UTC.                                                                                                            |
| Network    | Contract tests reach only the Postgres database `<DB_NAME>_e2e`, which `src/tests/e2e/global-setup.ts` migrates with `prisma migrate deploy`. The app has no outside service today; when it gets one, a test replaces it with `createTestApp({ override })`.                                                                   |
| Storage    | `reset(t)` in `beforeEach` truncates every table except `_prisma_migrations` (`TRUNCATE ... RESTART IDENTITY CASCADE`) and clears the failed login counts. The test builds its rows with `createUser` or the API. `src/tests/e2e/app.e2e.ts` proves the reset.                                                                 |
| API errors | —  There is no browser. A contract test sends the bad input itself (wrong password, malformed email, expired token) and reads the real error response.                                                                                                                                                                         |
| Session    | —  The API has no browser session. A token comes from `POST /auth/login` (`login`, `signIn`) for a fixture user, and an expired or forged token is built in the test.                                                                                                                                                          |
| Retries    | `retry: 0` in `vitest.config.mts`.                                                                                                                                                                                                                                                                                             |
| Parallel   | Rule test files run in parallel. The `e2e` project sets `fileParallelism: false`, because the files share one database. Tests in a file don't depend on each other's order.                                                                                                                                                    |
| Coverage   | `coverage.thresholds` in `vitest.config.mts`: 90% lines and branches with `perFile: true` on the globs of section 2. `pnpm test:coverage` runs both projects, so a contract test counts.                                                                                                                                       |

## 4. The test app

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

The e2e project sets `NODE_ENV=test`, a fixed `JWT_ACCESS_EXPIRES_IN`, `TRUST_PROXY_HOPS=0` and a high `LOGIN_FAILURE_LIMIT_PER_IP`, so only `login-limit.e2e.ts` meets the limit. A test that sends requests in parallel calls `t.app.listen(0)` first: otherwise Supertest opens a server per request and drops some. It also empties `DATABASE_URL`, `DB_SSL_MODE` and `DB_SSL_CA`: the tests wipe their database, so they only connect to `<DB_NAME>_e2e` through `DB_*`.

`request-log.e2e.ts` reads the lines the production logger writes; it is alone in its file because `nestjs-pino` keeps the logger of the first app a process starts. `seed.e2e.ts` runs the seed script against that database. `normalize-emails-migration.e2e.ts` tests a migration that changes data: in a schema of its own, it applies the earlier migrations, inserts rows, then applies the one under test. `database-ssl.e2e.ts` connects the app's client, the Prisma CLI and Prisma Studio to the fake server of `fixtures/tls-postgres.ts`, which needs `openssl` on the machine, to see which certificates each one accepts. `database-outage.e2e.ts` makes the database hang and come back, with shorter timeouts than the real ones (`src/infra/prisma/timeouts.ts`). `shutdown.e2e.ts` closes the app while a request is still arriving, and checks that it is answered and that no database connection is left.

`src/tests/docker-start.spec.ts` runs `scripts/docker-start.sh` with stand-ins for the Prisma CLI and `node`: what `MIGRATE_ON_START` does, a failed migration and a stop during one. What needs a real container (the schema engine, the exit code of `docker stop`, the health check) is checked by the `docker` job of CI.

**Timestamps and the fake clock.** Prisma fills `createdAt` (`@default(now())`) and `updatedAt` (`@updatedAt`) in the client, from `Date`, like the `deletedAt` the app sets. All of them start at `NOW` and tick forward, so a test checks them against a range from `NOW`, never for equality. Only raw SQL or a `dbgenerated()` default uses the Postgres clock. `beforeAll` (booting the app, and any data built there) runs before the clock is fixed, on the real date.

## 5. Templates

`t` is the test app each file builds in `beforeAll`, `service` the `UsersService` built in `beforeEach`.

Contract:

```ts
// src/tests/e2e/users.e2e.ts
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { createTestApp, reset, signIn, type TestApp } from "./app";

describe("Users", () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await createTestApp();
	});
	beforeEach(() => reset(t));
	afterAll(() => t.close());

	describe("DELETE /users/:id", () => {
		test("answers 403 when a user deletes another user's account", async () => {
			const user = await signIn(t, { email: "user@example.com" });
			const other = await signIn(t, { email: "other@example.com" });

			const response = await t
				.api()
				.delete(`/users/${other.id}`)
				.auth(user.token, { type: "bearer" });

			expect(response.status).toBe(403);
		});
	});
});
```

Rule:

```ts
// src/modules/users/users.service.spec.ts
import { ForbiddenException } from "@nestjs/common";
import { buildActor } from "@/tests/fixtures/users";
import { describe, expect, test } from "vitest";

describe("UsersService", () => {
	test("rejects a role change when users edit their own account", async () => {
		const self = buildActor({ userId: "user-1" });

		const update = service.update(self, "user-1", { role: "ADMIN" });

		await expect(update).rejects.toBeInstanceOf(ForbiddenException);
	});
});
```

A contract that saves data reads the row back with `t.prisma` and checks the response holds no password, hash or refresh token (`src/tests/e2e/users.e2e.ts`). `Users responses` in the same file replaces `UsersService` with one that returns whole stored rows, and checks the response schemas still keep the secrets out.

Every route with a body or a query has a 400 case for an unknown field, a wrong type and a missing field (or a 200 where every field is optional). A matched route always gives `:id` as a non-empty string with no other key, so its only 400 case is a control character (`/users/%00`); the guard checks that its schema is there.

## 6. Route table

| Route                       | Access                   | Allowed case                                                                                         | Denied cases                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Test                                                           |
| --------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `GET /health`               | Public                   | answers ok when no token is sent, also when the database is down or hangs                            | none: public route                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `health.e2e.ts`                                                |
| `GET /health/ready`         | Public                   | answers ok when the database answers                                                                 | 503 without connection detail when the database is down, hangs or refuses the app; the log has the code; answers ok again after a hang                                                                                                                                                                                                                                                                                                                                            | `health.e2e.ts`, `database-outage.e2e.ts`                      |
| Every route                 | —                        | every `@Body`, `@Query`, `@Param` and response body has a schema                                     | 400 with the messages and codes of each field; 400 when the body isn't an object                                                                                                                                                                                                                                                                                                                                                                                                  | `validation.e2e.ts`                                            |
| Any request                 | —                        | every error has the same body                                                                        | 400 field codes and malformed JSON; 413; 401; 403; 404 unknown route; 409 duplicate; 500 without internal detail, also when a `CHECK` refuses the row; `HEAD`                                                                                                                                                                                                                                                                                                                     | `errors.e2e.ts`                                                |
| Any response                | —                        | carries the security headers of `helmet`; Swagger UI still loads its scripts                         | none                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `security-headers.e2e.ts`                                      |
| Request log                 | —                        | logs the credential routes                                                                           | no password, hash or token in any line                                                                                                                                                                                                                                                                                                                                                                                                                                            | `request-log.e2e.ts`                                           |
| `POST /auth/login`          | Public, rate-limited     | returns an access and a refresh token when the password is right                                     | 401 wrong password; 401 when a new password or a deletion lands after the check; unknown email answered like a wrong password; the case of the email and the spaces around it are ignored; 400 empty email, unknown field, wrong type, missing field; logs in `josé@example.com` and `a!b@example.com`; 429 with `Retry-After` over the limit per email and address, and per address, also for guesses sent together, another spelling of the email or a forged `X-Forwarded-For` | `auth.e2e.ts`, `login-limit.e2e.ts`, `user-credentials.e2e.ts` |
| `POST /auth/refresh`        | Refresh token            | returns a new token pair when the refresh token is valid                                             | 401 no token; 401 access token instead; 401 token used a second time; 401 after logout; 401 when a new password or a deletion lands after the check                                                                                                                                                                                                                                                                                                                               | `auth.e2e.ts`, `user-credentials.e2e.ts`                       |
| `POST /auth/logout`         | Signed in                | clears the saved refresh token (204)                                                                 | 401 no token                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `auth.e2e.ts`                                                  |
| `GET /users`                | Admin                    | returns a page of users without their secrets                                                        | 401 no token; 403 caller isn't an admin; 400 page size over 100, unknown parameter, page not a number, control character in the search                                                                                                                                                                                                                                                                                                                                            | `users.e2e.ts`                                                 |
| `GET /users/me`             | Signed in                | returns the caller's own account, whatever their role                                                | 401 no token; 401 refresh token, expired token, token signed with another secret, deleted user                                                                                                                                                                                                                                                                                                                                                                                    | `users.e2e.ts`, `auth.e2e.ts`                                  |
| `GET /users/:id`            | Owner or admin           | returns the user's own account; an admin reads another user                                          | 401 no token; the same 403 for another account, a deleted one and an unknown id; 400 control character in the id; 404 unknown or deleted user, for an admin                                                                                                                                                                                                                                                                                                                       | `users.e2e.ts`                                                 |
| `POST /users`               | Admin                    | creates the user, with a hashed password, when an admin sends it                                     | 401 no token; 403 caller isn't an admin; 409 email taken, also by a request at the same time in another case; 400 unknown field, wrong type, missing field; saves the email normalized; accepts Unicode emails and a null name                                                                                                                                                                                                                                                    | `users.e2e.ts`                                                 |
| `PUT /users/:id`            | Owner or admin           | updates the user's own account; an admin changes another user's role                                 | 401 no token; 403 another user's account; 403 a user makes themselves an admin; 400 `password` or `email` sent, unknown field, wrong type, control character in the id, and nothing saved; a null name clears it                                                                                                                                                                                                                                                                  | `users.e2e.ts`                                                 |
| `PATCH /users/me/password`  | Signed in, rate-limited  | the new password logs in and the old one doesn't; the refresh token ends (204)                       | 401 no token, deleted user; 400 `INVALID_CREDENTIALS` wrong current password, or another change saved first; 429 after too many failures, its own or the login's, which it blocks too; 400 short password, unknown field, wrong type, missing field                                                                                                                                                                                                                               | `user-credentials.e2e.ts`                                      |
| `PATCH /users/me/email`     | Signed in, rate-limited  | the new email logs in and the old one doesn't; the session stays open; the current email is accepted | 401 no token, deleted user; 400 `INVALID_CREDENTIALS` wrong current password, also when the email is taken; 409 email taken, in any case; 429 like the password; 400 malformed email, unknown field, wrong type, missing field; saves the email normalized                                                                                                                                                                                                                        | `user-credentials.e2e.ts`                                      |
| `PATCH /users/:id/password` | Admin, on another person | sets the password and ends that person's refresh token, not the admin's (204)                        | 401 no token, deleted admin; 403 a user on their own, another user's or an admin's account; 403 the admin's own id; 404 unknown or deleted user; 400 short password, unknown field, wrong type, missing field, control character in the id                                                                                                                                                                                                                                        | `user-credentials.e2e.ts`, `users.e2e.ts`                      |
| `PATCH /users/:id/email`    | Admin, on another person | the new email logs in and the old one doesn't; that person's session stays open                      | 401 no token, deleted admin; 403 a user on their own, another user's or an admin's account; 403 the admin's own id; 404 unknown or deleted user; 409 email taken, in any case; 400 malformed email, unknown field, wrong type, missing field, control character in the id; saves the email normalized                                                                                                                                                                             | `user-credentials.e2e.ts`, `users.e2e.ts`                      |
| `DELETE /users/:id`         | Owner or admin           | deletes the user's own account; an admin deletes another user                                        | 401 no token; 403 another user's account; 400 control character in the id; 404 unknown id                                                                                                                                                                                                                                                                                                                                                                                         | `users.e2e.ts`                                                 |

## 7. Commands and CI

| Command              | Runs here                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`          | Rule tests (project `unit`, `src/**/*.spec.ts`). No database.                                                           |
| `pnpm test:coverage` | Both projects with the coverage thresholds. Needs the database: run `pnpm db:up` first.                                 |
| `pnpm test:e2e`      | Contract tests (project `e2e`, `src/tests/e2e/*.e2e.ts`). Needs the database: `pnpm db:up`.                             |
| `pnpm check`         | `pnpm standards` (shared files), `pnpm lint` (Biome and ESLint), `pnpm type-check` and `pnpm test` (the pre-push hook). |

CI (`.github/workflows/ci.yml`) has three jobs on every PR. `ci` runs `pnpm standards`, type-check, lint, `pnpm test`, the build and `pnpm openapi:check`. `e2e` starts a Postgres service and runs `pnpm test:coverage`. `docker` builds the image and starts it with an empty Postgres on a network with no way out, waits for `GET /health/ready` and the health check, and fails unless `docker stop` ends it with exit code 0.

## 8. Enforcement

Items of section 11 of `testing.md`:

| Item                                 | Rule or setting                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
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
| Coverage thresholds                  | `coverage.thresholds` with `perFile: true`, section 2                                                                                                                                                         |

The ESLint block covers `src/**/*.spec.ts` and `src/tests/**/*.ts`. The bans apply to test bodies only; helpers in `src/tests/` may loop.

## 9. Not in place yet

- **Coverage floors on two sensitive files.** `src/config/config.ts` has no floor yet. `src/app.logger.ts` has a rule test for the redaction, but its pino-pretty fallback only runs in development, so it has no floor either.
- **User text as data.** No test sends markup or injection text to a route.
- **Concurrency.** The creation of two users with one email, two changes of one password and guesses past the login limit are tested with parallel requests, and so is a login or a refresh that a new password or a deletion overtakes, with the row locked to fix the order (`saveInBetween` in `user-credentials.e2e.ts`). Two refreshes with the same token aren't.
- **The seed.** `src/infra/prisma/seed.ts` has no content test and is outside coverage.
