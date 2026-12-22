---

title: Shorten the shared utilities and drop RG and CNJ
stacks: [nest, next, vite]
breaking: true
---

## What changed

In `next` and `vite`, under `src/features/shared/` (a `nest` project only takes the shared files and the migration number):

- `useLocalStorage` has the same signature and holds its own code; `utils/storage/` (`readStoredValue`, `writeStoredValue`, `updateStoredValue`, `subscribeToStoredValue`) is gone. A write the browser refuses is dropped: the value stays as it was.
- `formatInTimeZone` uses `dayjs.tz`. A date alone still stays on its day, an instant still shows in `America/Sao_Paulo` whatever the machine's zone, and a missing or invalid date still shows as "-". The hour can be wrong near a daylight saving change of the machine's zone.
- RG and CNJ are gone: `rgSchema`, `REQUIRED_RG`, `formatCNJ`, `toMask.cnj`, `cnjRegexp` and `isValidCNJ`.
- The specs are down to five: CPF, CNPJ, `parseCents`, `toBRL` and `formatInTimeZone`. `formatInTimeZone.spec.ts` is a new shared file; the other four were already shared.

## Why

The boilerplates carried edge cases and Brazilian documents that no screen of theirs uses, and many more test lines than the test standard allows.

## Steps

A `next` or `vite` project:

1. Before the pull (if you already pulled, take the old code from the commit before it), look for `rgSchema`, `REQUIRED_RG`, `formatCNJ`, `toMask.cnj`, `cnjRegexp`, `isValidCNJ`, `readStoredValue`, `writeStoredValue`, `updateStoredValue`, `subscribeToStoredValue` and imports of `utils/storage`. A project that uses one keeps its own copy, in a file of its own outside the shared paths, and points its imports there. A project that wants a whole old file instead lists it in `standards.exclude`, while it is still in the manifest. Keeping the old `primitives.ts`, for its RG schema, needs `constants.ts` excluded too: the new one has no `REQUIRED_RG`.
2. Take the shared files.
3. A project with `formatInTimeZone.ts` in `standards.exclude` also adds `src/features/shared/utils/formatters/formatInTimeZone.spec.ts` to it, because the new spec imports that file. Delete the copied spec if the project doesn't have the function; adapt or delete it if the project's own version gives other results.
4. Delete these files, unless the project keeps them as its own: a pull only lists them.
   - `src/features/shared/utils/storage/index.ts`
   - `src/features/shared/utils/storage/storedValue.ts`
   - `src/features/shared/utils/storage/storedValue.spec.ts`
   - `src/features/shared/utils/regex/cnjRegexp.ts`
   - `src/features/shared/utils/regex/cnjRegexp.spec.ts`
   - `src/features/shared/schemas/primitives.spec.ts`
   - `src/features/shared/utils/formatters/centsToNumber.spec.ts`
   - `src/features/shared/utils/formatters/toCpfCnpj.spec.ts`
   - `src/features/shared/utils/formatters/toDate.spec.ts`
   - `src/features/shared/utils/formatters/toDateTime.spec.ts`
   - `src/features/shared/utils/formatters/toMask.spec.ts`
   - `src/features/shared/utils/formatters/toPercentage.spec.ts`
   - `src/features/shared/utils/formatters/toSearchParams.spec.ts`
   - `src/features/shared/utils/formatters/toTelephone.spec.ts`
   - `src/features/shared/utils/formatters/toTime.spec.ts`
   - `src/features/shared/utils/formatters/toZipCode.spec.ts`
   - `src/features/shared/utils/parser/parseBRLInput.spec.ts`
   - `src/features/shared/utils/parser/parseNumber.spec.ts`
   - `src/features/shared/utils/regex/brlRegexp.spec.ts`
   - `src/features/shared/utils/regex/dateRegexp.spec.ts`
   - `src/features/shared/utils/regex/emailRegex.spec.ts`
   - `src/features/shared/utils/regex/phoneRegexp.spec.ts`

   `src/features/shared/hooks/useZodForm/useZodForm.spec.tsx` was never shared and the boilerplates no longer have it: keep it or delete it.
5. Remove from `standards.exclude` every path that left the manifest, also of a file the project keeps: until then `pnpm standards` fails. The pull prints which ones.
6. Remove `export * from "./storage";` from `src/features/shared/utils/index.ts`.
7. Remove `primitives.spec.ts` from the `max-lines` exceptions of the ESLint config.
8. In `vite`, if `src/mocks/browser.ts` imports `readStoredValue`, read `localStorage` there instead, falling back to an empty list on malformed text.
9. Set `standards.migration` in `package.json` to `"0013"`.

A `nest` project: take the shared files and set `standards.migration` to `"0013"`.

## Check

`pnpm check` and `pnpm build` pass, and `pnpm standards` reports every shared file as matching the manifest.
