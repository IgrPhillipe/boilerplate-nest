---

title: Share and fix the Brazilian utilities and useLocalStorage
stacks: [next, vite]
breaking: true
---

## What changed

New shared files, under `src/features/shared/`: `utils/formatters/formatInTimeZone.ts`, `utils/parser/hasMinusSign.ts`, `utils/storage/`, `hooks/useLocalStorage/` and `schemas/{constants,primitives,primitives.spec}.ts`. The formatters, parsers and regexes that were already shared behave differently:

- **CPF and CNPJ** pass with the full mask or with none, and the alphanumeric CNPJ is accepted. A partial or wrong mask is refused. `cpfRegexp` and `cnpjRegexp` match both forms, so code that needs the mask has to check for it.
- `cnpjSchema` and `cpfCnpjSchema` return the text in uppercase. `isValidCNPJ` and `cnpjRegexp` refuse lowercase.
- `toCpfCnpj` shows a partial or wrong mask as it came instead of reformatting its digits, and `toMask.cnpj` keeps letters and ignores `maskType`.
- `parseCents`, `parseNumber`, `parseBRLInput` and `toMask.brl` keep a minus sign ("-" or "−") written before the first digit, but not the hyphen of a word ("pre-pago 5" is 5). `parseBRLInput` and `toMask.brl` show a sign typed before any digit as "-0,00" and "-R$ 0,00".
- `parseNumber` reads "1.5" as 1.5 (it was 15). Without a comma, dots are thousands separators only in groups of three, so "1.500" is still 1500. "1,234.56" and "1.23.456" are 0.
- `brlRegexp` matches the whole text, so an amount inside a longer text no longer passes. A leading minus is part of the amount.
- `rgSchema` accepts 5 to 14 characters, with a state code ("MG-", or "M") before them and a final X, instead of exactly 8 digits. It returns them without punctuation, letters included, and refuses other text around the number.
- `urlSchema` accepts only `http` and `https`.
- `toDate`, `toDateTime` and `toTime` show in `America/Sao_Paulo` instead of the machine's zone, and take `{ timeZone }`. A value without an offset is shown as written, so a date alone stays on its day. An offset can be written as "Z", "-03", "-0300" or "-03:00". An invalid date, or one that isn't ISO 8601, shows as "-".
- `useLocalStorage` follows other tabs and every user of the key, and no longer throws when the storage refuses a write: the value then lasts for the tab, until what the storage holds under the key changes (`clear`, `removeItem`, `setItem` or another tab). A change that leaves the stored text as it was isn't seen, unless another tab makes it while the key is subscribed. In server rendering and hydration it gives the initial value first and the stored one right after. Its value stays the same object until the stored text changes.

## Why

Valid documents were refused, amounts lost their sign or their decimal dot, dates depended on the machine, and a full storage crashed the screen.

## Steps

1. Copy every shared file of your stack, plus `standards/manifest.json`. If you added your own schemas or messages to `src/features/shared/schemas/`, move them to a file of your own first, or list those files in `standards.exclude`.
2. Add `export * from "./storage";` to `src/features/shared/utils/index.ts` if it isn't there.
3. If your sensitive list names the date formatters one by one (`vitest.config.ts` and `docs/testing-stack.md`), add `formatInTimeZone.ts`, and `utils/storage/storedValue.ts` if it isn't listed.
4. Check the callers of the functions above:
   - a value read with `parseCents`, `parseNumber` or `parseBRLInput` can now be negative;
   - a date formatter used for another region needs `{ timeZone }`, and a date in a format other than ISO 8601 has to be converted first;
   - a screen that reads `useLocalStorage` in server rendering shows the initial value for one render.
5. Set `standards.migration` in `package.json` to `"0008"`.

## Check

`pnpm check` passes, and `pnpm test:coverage` stays above the thresholds.
