---

title: Name files after each framework's generator
stacks: [nest, next, vite]
breaking: true
---

## What changed

- `docs/standards.md` has a "Naming" section: camelCase for variables and functions, PascalCase for types, classes and components, UPPER_SNAKE_CASE for constants, one main export per file, and the role files (`index.ts`, `requests.ts`, `query-keys.ts`, `<name>.schema.ts` and the others in use) that may export several things. "Functions" points to it.
- Files follow each framework's generator. nest: kebab-case, then `.` and the type (`users.service.ts`, `create-user.schema.ts`). next and vite: a file is named after what it exports (`HomePage.tsx`, `useGetUsers.ts`, `parseCents.ts`); route folders and route files are kebab-case, since they become URLs; generated code (shadcn's `components/ui/`, the Prisma client, `routeTree.gen.ts`) keeps the generator's names.
- Biome's `useFilenamingConvention` checks the case of every file name. `standards/biome.base.json` makes kebab-case the default for every file, which covers nest, the root configs and `standards/`. next and vite add one override per folder in their `biome.json`. The rule checks only the case; that a file is named after its export stays a review rule.
- next and vite: `src/features/shared/utils/regex/emailRegexp.ts` is now `emailRegex.ts`, the name of what it exports.
- next: `src/lib/query-client.ts` is now `src/lib/getQueryClient.ts`. vite: `src/lib/query-client.ts` is now `src/lib/queryClient.ts`.
- Each stack's `docs/conventions.md` has a "Files and folders" table: each folder, its convention and its Biome rule. next's no longer calls service, lib and server files kebab-case.

## Why

The three boilerplates named files by habit, and each doc said something a little different: next's conventions called lib and server modules kebab-case while its components and hooks were PascalCase and camelCase. Following the generator keeps a file where `nest generate`, `shadcn add` or the router plugin would put it, and a URL segment in the case a URL has. Biome now catches a wrongly cased name before review, so a case-only rename, which macOS and Windows don't see, doesn't reach git.

## Steps

1. Copy `standards/biome.base.json`. From now on every file name is kebab-case unless your `biome.json` says otherwise for its folder.
2. By stack, add the overrides to the end of `overrides` in your `biome.json` (later overrides win over the shared default):
   - nest: nothing. The shared default is the nest convention.
   - next:

     ```json
     {
     	"includes": ["src/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "strictCase": false, "filenameCases": ["camelCase", "PascalCase"] } } } } }
     },
     {
     	"includes": ["src/app/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "filenameCases": ["kebab-case"] } } } } }
     },
     {
     	"includes": ["src/app/**/_components/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "strictCase": false, "filenameCases": ["camelCase", "PascalCase"] } } } } }
     },
     {
     	"includes": ["src/components/ui/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "filenameCases": ["kebab-case"] } } } } }
     },
     {
     	"includes": ["src/services/*/query-keys.ts", "src/tests/**/global-setup.ts", "src/tests/setup-*.ts", "src/tests/e2e/*.e2e.ts", "src/features/shared/hooks/use-*.ts", "src/instrumentation-client.ts", "src/mdx-components.tsx"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "filenameCases": ["kebab-case"] } } } } }
     }
     ```

   - vite: the same `src/**` and `src/components/ui/**` overrides as next, then:

     ```json
     {
     	"includes": ["src/routes/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "filenameCases": ["kebab-case"], "match": "(?:-[a-zA-Z][a-zA-Z0-9]*(?:-[a-z0-9]+)*[.]|(?:[(][a-z0-9]+(?:-[a-z0-9]+)*[)]|_{0,2}[a-z0-9]+(?:(?:-|\\[[.]\\])[a-z0-9]+)*_?|\\$(?:[a-z][a-zA-Z0-9]*_?)?|(?:[a-z0-9]+-)*\\{-?\\$[a-z][a-zA-Z0-9]*\\}(?:\\[[.]\\][a-z0-9]+)?)[.])+()(tsx?)" } } } } }
     },
     {
     	"includes": ["src/routes/**/-*/**"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "strictCase": false, "filenameCases": ["camelCase", "PascalCase"] } } } } }
     },
     {
     	"includes": ["src/services/*/query-keys.ts", "src/tests/**/global-setup.ts", "src/tests/setup-*.ts", "src/tests/e2e/*.e2e.ts", "src/features/shared/hooks/use-*.ts", "src/vite-env.d.ts"],
     	"linter": { "rules": { "style": { "useFilenamingConvention": { "level": "error", "options": { "filenameCases": ["kebab-case"] } } } } }
     }
     ```

     The `src/routes/**` regex accepts TanStack Router's file routes: each `.` segment in kebab-case, with `__root`, a `-` prefix, a `(group)` folder, a `_layout` prefix, a `posts_` suffix, an escaped `[.]`, `$param` in camelCase, the `$` splat and `{-$param}`. The `src/routes/**/-*/**` override covers the folders the router ignores, such as `-components/`.

   Put the `src/**` override before the others: for one file, the last override that includes it wins. If your project has other folders with their own convention, add an override for each one, and list it in `docs/conventions.md`.
3. Find the offenders: run `pnpm lint`. Each file it reports under `lint/style/useFilenamingConvention` is renamed, or, if its name is a role name the boilerplate keeps (`query-keys.ts`, a setup file), added to the kebab-case override. Rename with `git mv`, and when only the case changes do it in two steps, which macOS and Windows need: `git mv src/lib/userCard.tsx tmp.tsx && git mv tmp.tsx src/lib/UserCard.tsx`. Then fix the imports, the configs that name the file (`vitest.config.ts`, `playwright.config.ts`, `tsconfig.json` paths) and the docs: `git grep -n <old-name> -- . ':!standards/migrations'` must print nothing.
4. By stack:
   - next and vite: if you kept `src/features/shared/utils/regex/emailRegexp.ts` and its spec, rename them to `emailRegex.ts` and `emailRegex.spec.ts`, and update the barrel `index.ts`.
   - next: if you kept `src/lib/query-client.ts`, rename it to `src/lib/getQueryClient.ts` and import `getQueryClient` from `@lib/getQueryClient`.
   - vite: if you kept `src/lib/query-client.ts`, rename it to `src/lib/queryClient.ts` and import `queryClient` from `@lib/queryClient`.
5. Copy `docs/standards.md`, and update the naming table of your `docs/conventions.md` to the "Files and folders" table of the boilerplate of your stack, with your own folders added.
6. Copy the other shared files, `standards/migrations/0005-file-naming.md` and `standards/manifest.json`, and set `standards.migration` in `package.json` to `"0005"`.

## Check

`pnpm check`, `pnpm test:coverage` and `pnpm build` pass, and `pnpm test:e2e` too if you renamed a file. To see the rule fire, create a wrongly cased file in a folder, such as `src/Bad_Name.ts`, run `pnpm lint:biome`, see `lint/style/useFilenamingConvention` reported for it, and delete it.
