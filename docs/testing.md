# Testing

The test standard for this API. Test what a client does, through the HTTP routes and down to the database. Write unit tests only for the rules where a bug costs data, money or access. Every test has the same layout, title and shape, and lint checks the parts a tool can check.

The same standard applies to the three boilerplates (`boilerplate-nest`, `boilerplate-next` and `boilerplate-vite`): the same sections, names, shape and rules. Only what depends on the stack changes: the runners in section 1, the sensitive list, the coverage map, the commands and the test environment in section 11. A change to the standard goes to the three together.

## 1. Kinds of test

| Kind         | Checks                                                                                       | Runner             | File                                | Runs     |
| ------------ | -------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------- | -------- |
| **Contract** | One route against the test database, from request to saved row: an allowed and a denied case | Vitest + Supertest | `src/tests/e2e/<module>.e2e.ts`     | Every PR |
| **Rule**     | A function or service method on the sensitive list (section 2)                               | Vitest             | `<file>.spec.ts` next to the source | Every PR |

The contract test is the journey of an API: route → guard → service → database. It boots the real `AppModule` with the same setup as `main.ts` (`configureApp`), so pipes, guards, filters and Prisma run as in production.

## 2. What gets a rule test

Only these, because a bug in them is invisible in a happy-path response or costs someone data, money or access:

- **Auth and permissions:** who may read or change what, password checks, guards.
- **Tokens and secrets:** signing, rotation, revocation, hashing, secrets never leaving the app.
- **Persistence and migrations:** soft deletes, unique rules, data that a migration rewrites.
- **Money or scoring rules:** prices, balances, grades, points.
- **Dates and time zones:** expiry, deadlines, local days.
- **Input validation:** environment and request rules that guard the rest of the code.
- **Rate limits:** who gets throttled, and when.

Everything else is covered by a contract test or isn't tested. Don't write tests for controllers, DTOs, mappers, module wiring, private helpers or third-party libraries, and no snapshot tests.

## 3. Names

### Files and folders

- Rule: `<file>.spec.ts`, next to the file it tests: `users.service.ts` and `users.service.spec.ts`.
- Contract: `src/tests/e2e/<module>.e2e.ts`, flat, one file per module: `auth.e2e.ts`, `users.e2e.ts`, `health.e2e.ts`.
- Test app helpers: `src/tests/e2e/app.ts` (`createTestApp`, `reset`, `login`, `signIn`).
- Fixtures and builders: `src/tests/fixtures/` (`clock.ts`, `env.ts`, `users.ts`), imported as `@tests/fixtures/<name>`.
- Neither `src/tests/` nor `*.spec.ts` reaches `dist` (`tsconfig.build.json`).

### Titles

`describe` names the unit or the area, exactly as in the code or the API: `describe("UsersService")`, `describe("Users")`, and inside it the route: `describe("PUT /users/:id")`.

The test title is one English sentence that says what happens and when. Read together, `describe` and the title make a statement that is true when the test passes:

```
<Area or unit> › <result> when <condition>
```

| ✓                                                                                             | ✗                                       |
| --------------------------------------------------------------------------------------------- | --------------------------------------- |
| `Users › PUT /users/:id › answers 403 when a user edits another user's account`               | `Users › PUT › 403`                     |
| `Auth › Access token › answers 401 when the token has expired`                                | `Auth › should reject expired tokens`   |
| `UsersService › update › saves a hash and clears the refresh token when the password changes` | `UsersService › update works correctly` |
| `validateEnv › rejects the .env.example secrets when NODE_ENV is production`                  | `validateEnv › test placeholders`       |

- Start lowercase, in the present tense. Never "should", "works", "correctly", "properly", "test" or a ticket number.
- Text the client sees stays exactly as the API sends it, in quotes: `answers "Insufficient role" when the caller isn't an admin`.
- A parametrized test puts its parameter in the title: `` `rejects ${field} when it is empty` ``.
- At most about 100 characters. If it doesn't fit, the test checks more than one thing.

## 4. Shape of a test

- **One behavior per test.** Several `expect` calls are fine when they check the same behavior.
- **Arrange, Act, Assert**, as three blocks separated by a blank line, with no comments to label them.
- **No logic in the body:** no `if`, no `try`, no loops except over the expected values. A table of cases uses `test.each` or a loop that creates tests. A helper that repeats a request lives outside the test, named for what it does (`useUpTheLimit`).
- **Check outcomes, not internals:** the status and body a client gets, or what a public function returns or saves. In a rule test, what reaches the repository mock is what the service saves. Never a private field, a call count of our own helpers or a log line.
- **Contract tests assert after the request:** `const response = await t.api()...;` then `expect(response.status)`. Supertest's `.expect(...)` chain is for helpers only, so the Act and Assert blocks stay apart.
- **Contract tests go through the test app** (`src/tests/e2e/app.ts`): `createTestApp` in `beforeAll`, `reset` in `beforeEach`, `close` in `afterAll`.
- **Use `test`, never `it`.** Import `describe`, `expect`, `test` and `vi` from `vitest`; there are no globals.

### Templates

`service` and `t` stand for the `UsersService` and the test app that each file builds in `beforeEach` and `beforeAll`.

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

```ts
// src/modules/users/users.service.spec.ts
import { describe, expect, test } from "vitest";

import { buildActor } from "@tests/fixtures/users";

describe("UsersService", () => {
	test("rejects a role change when users edit their own account", async () => {
		const self = buildActor({ userId: "user-1" });

		const update = service.update(self, "user-1", { role: "ADMIN" });

		await expect(update).rejects.toBeInstanceOf(ForbiddenException);
	});
});
```

## 5. Determinism

A test passes or fails the same way every time, on any machine, in any order.

- **Clock:** fixed. `src/tests/setup.ts` sets `Date` to `NOW` (`src/tests/fixtures/clock.ts`) before each test; only `Date` is faked, so timers and the database driver run for real. A test about expiry moves the clock with `vi.setSystemTime`. Rules that depend on time take `now` from `Date`, never from the database clock.
- **Random:** seeded or irrelevant. A test never asserts on a random value; code that shuffles takes a seed, and the test fixes it.
- **Network:** none outside the machine. Contract tests reach only the test database (`<DB_NAME>_e2e`), which `src/tests/e2e/global-setup.ts` creates and migrates; outside services are replaced in the testing module (`overrideProvider`).
- **Storage:** each test starts empty: `reset` clears the database and the rate-limit counters, and the test builds what it needs through a fixture or the API itself.
- **Waiting:** never `setTimeout`, `sleep` or a fixed delay (lint blocks `setTimeout` and `setInterval`). Await the request or the outcome.
- **Retries:** zero (`retry: 0`). A flaky test is a bug: fix it or delete it in the same PR.
- **Parallel:** rule test files run in parallel. Contract test files share the test database, so they run one at a time; tests inside a file never depend on each other's order.

## 6. Data and security

- **Fixtures are small and made up.** Never real user data, real names or real emails: use `@example.com` addresses and names like "Sample User".
- **No secrets in tests.** Passwords and JWT secrets are fake fixture values (`TEST_PASSWORD`, `"a".repeat(32)`). Keys marked live or production never appear.
- **Secrets never leak:** a rule test checks that responses and saves hold no password, refresh token or hash in clear.
- **Every protected route has a denied case:** without a session, with the wrong role, and on another user's resource, where the route has a role or an owner. The route table below lists them.
- **Tokens are attacked, not only used:** an expired token, a token signed with another secret, a refresh token used as an access token, a token of a deleted user.
- **Not in place yet: secrets in logs.** The request logger (`nestjs-pino`) prints request headers, including `Authorization`, and no test checks that logs hold no token. It needs a `redact` setting and a rule test.

## 7. Coverage

Coverage is measured against risk, not as one percentage for the repo:

- **Routes:** the route table below lists every route with its allowed and denied cases. A new route adds a row in the same PR.
- **Sensitive modules:** the auth module (`src/modules/auth/**`, with its guards and strategies) and the permission rules (`src/modules/users/users.service.ts`) keep 90% line and branch coverage, enforced by Vitest thresholds. `pnpm test:coverage` runs rule and contract tests together, so a route test counts.
- **Bugs:** every fix adds a regression test at the highest level that reproduces it, usually a contract test. Its title states the correct behavior, not the bug.

### Route table

| Route                | Access               | Allowed case                                                         | Denied cases                                                                                                                            | Test                          |
| -------------------- | -------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `GET /health`        | Public               | answers ok when no token is sent                                     | none: public route                                                                                                                      | `health.e2e.ts`               |
| `POST /auth/login`   | Public, rate-limited | returns an access and a refresh token when the password is right     | 401 wrong password; unknown email answered like a wrong password; 400 malformed email; 429 over the limit                               | `auth.e2e.ts`                 |
| `POST /auth/refresh` | Refresh token        | returns a new token pair when the refresh token is valid             | 401 no token; 401 access token instead; 401 token used a second time; 401 after logout                                                  | `auth.e2e.ts`                 |
| `POST /auth/logout`  | Signed in            | revokes the refresh token                                            | 401 no token                                                                                                                            | `auth.e2e.ts`                 |
| `GET /users`         | Signed in            | returns a page of users without their secrets                        | 401 no token; 401 refresh token, expired token, token signed with another secret, deleted user; 400 page size over 100                  | `users.e2e.ts`, `auth.e2e.ts` |
| `GET /users/:id`     | Signed in            | returns the user when the id exists                                  | 401 no token; 404 unknown or deleted user                                                                                               | `users.e2e.ts`                |
| `POST /users`        | Admin                | creates the user when an admin sends it                              | 401 no token; 403 caller isn't an admin; 409 email taken                                                                                | `users.e2e.ts`                |
| `PUT /users/:id`     | Owner or admin       | updates the user's own account; an admin changes another user's role | 401 no token; 403 another user's account; 403 a user changes an admin's password; 403 a user makes themselves an admin; 409 email taken | `users.e2e.ts`                |
| `DELETE /users/:id`  | Owner or admin       | deletes the user's own account; an admin deletes another user        | 401 no token; 403 another user's account; 404 unknown id                                                                                | `users.e2e.ts`                |

## 8. When to add a test

| Change                           | Test                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------- |
| A new route                      | A contract test with an allowed and a denied case, and a row in the route table |
| A new rule on the sensitive list | Rule tests for each case, including empty and invalid input                     |
| A new module                     | `src/tests/e2e/<module>.e2e.ts`                                                 |
| A migration that rewrites data   | A contract test that reads the rewritten data through the API                   |
| A bug fix                        | A regression test that fails before the fix                                     |
| A refactor                       | No new test; the existing ones pass before and after                            |

## 9. Commands and CI

| Command              | Runs                                                                               |
| -------------------- | ---------------------------------------------------------------------------------- |
| `pnpm test`          | Rule tests (Vitest project `unit`)                                                 |
| `pnpm test:e2e`      | Contract tests (project `e2e`) against the Docker Postgres; run `pnpm db:up` first |
| `pnpm test:coverage` | Both projects, with the coverage thresholds                                        |
| `pnpm check`         | Lint, types and `pnpm test` (the pre-push hook)                                    |

Both projects live in `vitest.config.mts`. CI runs lint, types, rule tests and the build in one job, and `pnpm test:coverage` against a Postgres service in another, on every PR.

## 10. Review checklist

- [ ] The test is the right kind (section 1), and a rule test is on the sensitive list.
- [ ] The file name, `describe` and title follow section 3.
- [ ] Arrange, Act, Assert; one behavior; no logic in the body.
- [ ] It fails without the change: break the code once and watch it fail.
- [ ] No fixed waits, outside network, real dates or shared state.
- [ ] No real personal data or secrets in fixtures.
- [ ] A new or changed route has its allowed and denied cases, and the route table is updated.

## 11. Enforcement

These parts of the standard are checked by tools, so a PR that breaks them fails:

- **ESLint** (`@vitest/eslint-plugin` on `*.spec.ts` and `src/tests/`): `test` instead of `it`, lowercase titles without "should", "works", "correctly", "properly" or "test", no focused tests, no skipped test without a reason, no `setTimeout` or `setInterval`, no conditions in a test, and every test asserts something.
- **Vitest:** the `unit` project runs only `src/**/*.spec.ts` and the `e2e` project only `src/tests/e2e/*.e2e.ts`, in the `node` environment (an API has no browser), with no globals, no retries, and 90% line and branch thresholds on the sensitive modules.

A skip needs a disable comment that says why:

```ts
// eslint-disable-next-line vitest/no-disabled-tests -- waits on the fix in the upstream driver
test.skip("...", () => {});
```

The rest (the sensitive list, Arrange-Act-Assert, the route table) is checked in review with section 10.
