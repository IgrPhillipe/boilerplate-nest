---

title: Catch the shared docs up with the code
stacks: [nest, next, vite]
breaking: false
---

## What changed

- `docs/standards.md`: the role files match the ones in use, the examples name files and classes that exist, and a mock worker that fails to start is no longer given as an error to log and carry on.
- `docs/testing.md`: a spec about a wait, such as the delay between retries, may fake the timers.
- `src/tests/standards.spec.ts`: tests for the migration checks and the shared blocks.

## Why

The docs named things that had been renamed or removed.

## Steps

1. Copy every shared file of your stack, plus `standards/manifest.json`.
2. Set `standards.migration` in `package.json` to `"0009"`.

## Check

`pnpm check` passes.
