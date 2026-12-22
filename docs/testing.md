# Testing

The test standard for every app built from the team boilerplates (`boilerplate-nest`, `boilerplate-next` and `boilerplate-vite`). Test what a user or a client does, end to end. Write unit tests only for the rules where a bug costs money, data or access. Every test has the same layout, title and shape, and tools check the parts a tool can check.

This file is the same in every repository and says **what** holds. [`testing-stack.md`](testing-stack.md) says **how** this repository meets it: the runners, the sensitive modules, the test app, the templates, the route table or journey map, the commands and what isn't in place yet. A change to this file goes to the three boilerplates together; the standards check fails when one falls behind.

## 1. Kinds of test

| Kind         | Checks                                                                                                          | File                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Journey**  | A user flow in the browser, from click to saved result                                                          | `src/tests/e2e/<area>.e2e.ts`                                |
| **Contract** | One route, procedure or action, through its real entry point and down to the data: an allowed and a denied case | `src/tests/e2e/<area>.e2e.ts` or `<file>.spec.ts` next to it |
| **Rule**     | A function on the sensitive list (section 2)                                                                    | `<file>.spec.ts` next to the source                          |
| **Content**  | Data the app ships, such as translation catalogs or a demo seed: complete, consistent, deterministic            | `<file>.spec.ts` next to the data                            |

Each repository uses the kinds that fit its stack; `testing-stack.md` names them with their runner. A contract test is the journey of an API: it runs the same setup as production, so validation, guards, error handling and the database behave as they do there. Snapshot and screenshot comparisons aren't a kind of test.

## 2. What gets a rule test

Only these, because a bug in them is invisible in a happy path or costs someone money, data or access:

- **Auth and permissions:** who may read or change what, guards, ownership, what each role sees.
- **Tokens and secrets:** signing, refresh, revocation, hashing, sessions ending, secrets never leaving the app.
- **Persistence and migrations:** save and load, unique and foreign-key rules, transactions that roll back together, migrations that rewrite data, what the browser may and may not keep.
- **Money:** amounts, cents, rounding, prices, totals, balances.
- **Data sync:** the requests that read or change server data, retry policy, ownership of a record.
- **Dates and time zones:** local days, deadlines, windows at their edges, formatting a UTC time.
- **Input validation:** environment variables, request bodies, form schemas, document numbers, URL params, which are untrusted.
- **Rate limits:** who gets throttled, and when.
- **Platform traps:** code that behaves differently on another runtime, browser or device, such as regex flags or `Intl` output.

Each app adds the rules of its own domain to this list in `testing-stack.md` (grades, seats, scores, stock). Everything else is covered by a journey or a contract, or isn't tested. Don't write tests for components, pages, hooks, styles, store setters, controllers, DTOs, mappers, module wiring, mocks, private helpers or third-party libraries, and no snapshot tests. When a component, hook or controller holds a sensitive rule, move the rule into a pure function and test that.

## 3. Names

### Files and folders

- Rule and content: `<file>.spec.ts`, next to the file it tests.
- Journey and contract: `src/tests/e2e/<area>.e2e.ts`, flat, one file per area or module. When a file grows past about 800 lines, split it by topic with a flat name: `enrollments-window.e2e.ts`.
- The test app or app fixture: `src/tests/e2e/app.ts`. Fixtures, builders and factories: `src/tests/fixtures/`.
- A spec of a script the boilerplates share, such as `standards/check-standards.mjs`, lives in `src/tests/`, as `standards.spec.ts`.
- Test files never reach the production build.

### Titles

`describe` names the unit or the area, exactly as in the code or the app: `describe("parseCents")`, `describe("Checkout")`. Inside an API area, a nested `describe` names the route: `describe("PUT /users/:id")`.

The test title is one English sentence that says what happens and when. Read together, `describe` and the title make a statement that is true when the test passes:

```
<Area or unit> › <result> when <condition>
```

| ✓                                                                               | ✗                                    |
| ------------------------------------------------------------------------------- | ------------------------------------ |
| `Checkout › paying with an expired card shows the error and keeps the cart`     | `Checkout › card test`               |
| `parseCents › a value with thousands separators keeps its cents`                | `parseCents › should work with dots` |
| `Users › PUT /users/:id › answers 403 when a user edits another user's account` | `Users › PUT › 403`                  |
| `Projects › a member can't open another team's project`                         | `Projects › works correctly`         |

- Start lowercase, in the present tense. Never "should", "works", "correctly", "properly", "test" or a ticket number.
- Text the user or the client sees stays exactly as shown or sent, in its language, in quotes: `"Salvar" stays disabled until the form is valid`.
- A parametrized test puts its parameter in the title: `` `${path} opens without errors` ``.
- At most about 100 characters. If it doesn't fit, the test checks more than one thing.

## 4. Shape of a test

- **One behavior per test.** Several assertions are fine when they check the same behavior.
- **Arrange, Act, Assert**, as three blocks separated by a blank line, with no comments to label them.
- **No logic in the body:** no `if`, no `try`, no loops except over the expected values. A table of cases is a parametrized test. A helper that repeats an action lives outside the test, named for what it does (`useUpTheLimit`).
- **Check outcomes, not internals:** what the user sees, the status and body a client gets, the rows that are saved, or what a public function returns. Never a private field, a call count of our own code, a render count or a log line (except the test that proves a secret stays out of the logs).
- **Act, then assert:** the request or the action is its own step, and the assertions read its result.
- **Journeys find elements the way a person does:** by role, label or visible text. A test id only when there is no accessible name, and then the accessible name is the bug to fix.
- **Journeys and contracts go through the test app** (`src/tests/e2e/app.ts`), which sets up everything section 5 asks for. Data comes from fixtures and factories, never from another area's routes or screens.
- **Use `test`, never `it`.** Import the test functions from the runner; there are no globals.

## 5. Determinism

A test passes or fails the same way every time, on any machine, in any order, on any date.

- **Clock:** fixed. Every test starts at `NOW` from `src/tests/fixtures/clock.ts`. Only the date is faked, and it ticks forward from `NOW` so code that measures elapsed time still works; timers stay real, except in a spec about a wait, such as the delay between retries, which fakes them too. A test about expiry moves the clock itself. Rules that depend on time take `now` as a parameter where they can.
- **Time zone:** fixed, `TIME_ZONE` from the same file, in every runner and in the app under test. A test about local days never relies on the machine's zone.
- **Random:** seeded or irrelevant. A test never asserts on a random value; code that shuffles or generates ids takes a seed, and the test fixes it.
- **Network:** none outside the machine. Journeys reach only the app; any other request fails the test. Contracts reach only the test database. Outside services are replaced in the test app.
- **Storage:** each test or file starts empty, and builds what it needs through a fixture or the app's own actions. The test database is created and migrated for the run and cleared before each file or test.
- **API errors:** a journey forces an error response through the test app, never by breaking the mock data.
- **Waiting:** never a fixed delay. Wait for something the user would see, the response, or the row.
- **Concurrency:** a test of parallel requests fires them for real and asserts on the final state, never on timing.
- **Retries:** zero. A flaky test is a bug: fix it or delete it in the same PR.
- **Parallel:** tests don't share state. Files that share a database run one at a time; everything else runs in parallel.

## 6. Data and security

- **Fixtures are small and made up.** Never real user data, real names, real emails or real document numbers. Emails use a reserved domain (`example.com`, `example.test`).
- **No secrets in tests.** Passwords, tokens and keys are generated by the fixture and visibly fake. Keys marked live or production never appear, and nothing secret goes in a variable that ships to the browser.
- **Secrets never leak:** a rule test checks that what the app returns, stores, exports or logs holds no password, token or hash.
- **Every protected route has a denied case:** without a session, with the wrong role, and on another user's resource, wherever the route has a role or an owner. The route table or journey map lists them.
- **Tokens are attacked, not only used:** an expired token, a token signed with another secret, a refresh token used as an access token or used twice, a token of a deleted or inactive user.
- **User text is data:** where user text reaches HTML, a query or an AI model, a test sends text written as markup or as an instruction and checks that it is shown or handled as text.
- **Journeys fail on any console error**, so a crash on any screen fails the PR. An expected error is let through only in the test app, by status and URL, and a known bug only until its fix.

## 7. Coverage

Coverage is measured against risk, not as one percentage for the repository:

- **Routes and journeys:** `testing-stack.md` keeps the route table (every route with its allowed and denied cases) or the journey map (every critical flow with its test and status: Done, Partly, To do). A new route or a screen that changes user data adds a row in the same PR.
- **Smoke:** every route of the app opens without a console error.
- **Sensitive modules:** every file on the sensitive list keeps 90% line and branch coverage, per file. A new sensitive module adds its path to the thresholds.
- **Bugs:** every fix adds a regression test at the highest level that reproduces it. Its title states the correct behavior, not the bug.

## 8. When to add a test

| Change                           | Test                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| A new rule on the sensitive list | Rule tests for each case, including empty and invalid input, and its coverage path |
| A new route, procedure or action | A contract with an allowed and a denied case, and a row in the route table         |
| A new screen                     | A route in the smoke list; a journey if it changes user data                       |
| A new protected route or screen  | The denied cases of section 6                                                      |
| A migration that rewrites data   | A contract that reads the rewritten data back                                      |
| A bug fix                        | A regression test that fails before the fix                                        |
| A refactor                       | No new test; the existing ones pass before and after                               |

## 9. Commands

The same script names in every repository; `testing-stack.md` says what each runs here.

| Command              | Runs                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `pnpm test`          | The fast tests: rules, content, and contracts without a database |
| `pnpm test:coverage` | The same with the coverage thresholds                            |
| `pnpm test:e2e`      | Journeys or contracts against the running app or test database   |
| `pnpm check`         | Shared files, lint, types and `pnpm test` (the pre-push hook)    |

CI runs all of them on every PR. Run them locally before pushing.

## 10. Review checklist

- [ ] The test is the right kind (section 1), and a rule test is on the sensitive list.
- [ ] The file name, `describe` and title follow section 3.
- [ ] Arrange, Act, Assert; one behavior; no logic in the body.
- [ ] It fails without the change: break the code once and watch it fail.
- [ ] No fixed waits, outside network, real dates or shared state.
- [ ] No real personal data or secrets in fixtures.
- [ ] A protected route has its denied cases, and the route table or journey map is updated.

## 11. Enforcement

These parts are checked by tools, so a PR that breaks them fails:

- `test` instead of `it`; lowercase titles without the banned words; no focused tests; no conditions, `try` or fixed waits in a test; every test asserts something.
- A skipped test only with a reason, written in the disable comment:

  ```ts
  // eslint-disable-next-line vitest/no-disabled-tests -- waits on the fix in the upstream driver
  test.skip("...", () => {});
  ```

- Each runner picks only its own files, has no globals, never retries, and runs in `TIME_ZONE`.
- The coverage thresholds of section 7.

`testing-stack.md` names the rule or setting behind each. The rest (the sensitive list, Arrange-Act-Assert, the route table or journey map) is checked in review with section 10.
