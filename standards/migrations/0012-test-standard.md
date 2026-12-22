---

title: Start from no test
stacks: [nest, next, vite]
breaking: true
---

## What changed

- `docs/testing.md` starts from no test: a test is added only when its table asks for it, within the limit it sets. It replaces the sensitive list, the route table and journey map, the regression test for every fix and the coverage section.
- `standards/eslint.tests.mjs` caps a test file at 200 lines, blank lines and comments aside (`max-lines`).
- `AGENTS.md` and the pull request template point at the table.
- The boilerplates have no coverage floor. `test:coverage` still reports coverage, and CI runs the tests without it.
- `src/tests/standards.spec.ts` is no longer a shared file.

## Why

Tests piled up well past what they protected, and they made every change and every new project heavier.

## Steps

1. Copy the shared files.
2. Delete `src/tests/standards.spec.ts`: a sync only lists it as no longer shared and leaves it in place. Drop it from `standards.exclude` if it is listed there, and from the `include` or `exclude` of any `tsconfig` that names it.
3. Run `pnpm lint`. List each test file over 200 lines in the project's own ESLint config, after the shared test rules, with a comment saying the list only shrinks. No glob:

   ```js
   {
   	// Longer than the limit before it existed. This list only shrinks.
   	files: ["src/modules/orders/orders.service.spec.ts"],
   	rules: { "max-lines": "off" },
   },
   ```

4. The table is for new tests. Delete none because of this migration.
5. The coverage floor is the project's own choice: keep its thresholds, or remove them from the Vitest config and run `pnpm test` (or `pnpm test:e2e`) in CI instead of `pnpm test:coverage`, checking that no test stops running.
6. Update `docs/testing-stack.md`: drop the references to the sensitive list, the route table and the section numbers of the old `docs/testing.md`.
7. Set `standards.migration` in `package.json` to `"0012"`.

## Check

`pnpm check` passes, and `pnpm standards` reports every shared file as matching the manifest.
