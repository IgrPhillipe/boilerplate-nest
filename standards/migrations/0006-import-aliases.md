---

title: Import everything through the @ alias
stacks: [nest, next, vite]
breaking: true
---

## What changed

- The only import alias is `@/*`, which is `./src/*`, in the three boilerplates. nest drops `@common`, `@infra`, `@modules`, `@config` and `@tests`; next and vite drop `@components`, `@features`, `@config`, `@lib`, `@services`, `@providers`, `@styles`, `@assets` and, in next, `@server` and, in vite, `@routes`.
- `../` is forbidden; `./` stays for a sibling file or a barrel. Generated code (the Prisma client, shadcn's `components/ui/`, `routeTree.gen.ts`) is outside the rule.
- `standards/eslint.base.mjs` exports `IMPORT_PATTERNS` and turns on `no-restricted-imports` with it, and `standards/eslint.tests.mjs` spreads it into its own `no-restricted-imports` for test files (in flat config the last rule wins, so a stack's own rule has to include the patterns).
- vite's root `tsconfig.json` now has `compilerOptions.paths`, so the shadcn CLI resolves the alias; `components.json` in next and vite lists `@/components`, `@/lib/utils`, `@/components/ui`, `@/lib` and `@/features/shared/hooks`.
- `docs/standards.md` has an "Imports" section; each `docs/conventions.md` has a short "Imports" section in place of "Path Aliases".

## Why

Three stacks had three alias sets (five in nest, ten in next, eleven in vite), and the docs and the code disagreed on which to use. Next and vite already had `@/*` next to the others, and shadcn writes `@/components/ui/...` itself. One alias keeps an import the same when a file moves, needs one line in each config, and gives the lint one rule to check.

## Steps

1. Copy `standards/eslint.base.mjs`, `standards/eslint.tests.mjs` and `docs/standards.md`. If your `eslint.config.mjs` has a `no-restricted-imports` of its own, import `IMPORT_PATTERNS` from `./standards/eslint.base.mjs` and put it in that rule's `patterns`, because the last one wins.
2. Leave only `@/*` in the configs:
   - every `tsconfig*.json`: `"paths": { "@/*": ["./src/*"] }`. vite also needs it in the root `tsconfig.json` (`"compilerOptions": { "paths": { "@/*": ["./src/*"] } }`, next to `files` and `references`), or the shadcn CLI can't find the alias.
   - next and vite: in `vitest.config.ts` (and `vite.config.ts` for vite) keep `"@": resolve(import.meta.dirname, "src")` and delete the other `resolve.alias` entries. nest's Vitest reads `tsconfig.json` (`resolve: { tsconfigPaths: true }`), so it needs nothing.
   - next and vite: in `components.json`, `aliases` become `"components": "@/components"`, `"utils": "@/lib/utils"`, `"ui": "@/components/ui"`, `"lib": "@/lib"`, `"hooks": "@/features/shared/hooks"`.
3. Save the script below as `codemod-aliases.mjs` outside the project (or delete it afterwards) and run it from the project root, first with `--dry`. It rewrites static imports, `export ... from`, `import()`, `import type` and `vi.mock`, `vi.importActual` and the like: a per-folder alias becomes `@/<folder>`, and a `../` path that resolves inside `src` becomes `@/<path from src>`. It skips `node_modules`, `dist`, `.next`, `generated` and `*.gen.ts`. It leaves npm scopes (`@nestjs/`, `@prisma/`, `@tanstack/`) alone, and lists a `../` that points outside `src` without changing it: fix those by hand with the smallest exception (a `./` or an alias path the build can resolve). If your project has aliases of its own, pass them: `--aliases name1,name2`, folder names without the `@`.

   ```js
   // Usage: node codemod.mjs [--dry] [--aliases a,b,c] [dir]
   // Rewrites per-folder aliases and "../" specifiers that resolve inside src/ to "@/...".
   import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
   import { dirname, join, relative, resolve, sep } from "node:path";

   const args = process.argv.slice(2);
   const dry = args.includes("--dry");
   const flagValue = (name) => {
   	const i = args.indexOf(name);
   	return i === -1 ? undefined : args[i + 1];
   };
   const consumed = new Set(["--aliases", flagValue("--aliases")]);
   const root = resolve(args.find((a) => !a.startsWith("--") && !consumed.has(a)) ?? ".");
   const src = join(root, "src");
   const aliases = (flagValue("--aliases") ?? "common,infra,modules,config,tests,lib,features,components,services,server,providers,styles,assets,routes,hooks").split(",");
   const SKIP = new Set(["node_modules", "dist", ".next", ".git", ".claude", ".agents", "generated", "coverage", "playwright-report", "test-results"]);
   const EXT = /\.(?:[cm]?[jt]sx?)$/;

   const walk = (dir, out = []) => {
   	for (const name of readdirSync(dir)) {
   		if (SKIP.has(name) || name.endsWith(".gen.ts")) continue;
   		const p = join(dir, name);
   		const s = statSync(p);
   		if (s.isDirectory()) walk(p, out);
   		else if (EXT.test(name) && !name.endsWith(".d.ts")) out.push(p);
   	}
   	return out;
   };

   const aliasRe = new RegExp(`^@(${aliases.join("|")})(?=/|$)`);
   const outside = [];
   let total = 0;
   const perFile = {};

   const convert = (spec, file) => {
   	if (aliasRe.test(spec)) return spec.replace(aliasRe, "@/$1");
   	if (spec.startsWith("../") || spec === "..") {
   		const abs = resolve(dirname(file), spec);
   		const rel = relative(src, abs);
   		if (rel.startsWith("..") || rel === "") {
   			outside.push(`${relative(root, file)}: ${spec}`);
   			return spec;
   		}
   		return `@/${rel.split(sep).join("/")}`;
   	}
   	return spec;
   };

   const S = String.raw`(?<q>["'])(?<spec>[^"'\n]+)\k<q>`;
   const patterns = [
   	new RegExp(String.raw`(\bfrom\s*)${S}`, "g"),
   	new RegExp(String.raw`(\bimport\s*)${S}`, "g"),
   	new RegExp(String.raw`(\b(?:import|require|vi\.(?:mock|doMock|unmock|doUnmock|importActual|importMock)|jest\.(?:mock|requireActual))\s*(?:<[^>()]*>)?\(\s*)${S}`, "g"),
   ];

   for (const file of walk(root)) {
   	const text = readFileSync(file, "utf8");
   	let next = text;
   	let n = 0;
   	for (const re of patterns) {
   		next = next.replace(re, (m, pre, ...rest) => {
   			const { q, spec } = rest.at(-1);
   			const out = convert(spec, file);
   			if (out === spec) return m;
   			n++;
   			return `${pre}${q}${out}${q}`;
   		});
   	}
   	if (n) {
   		total += n;
   		perFile[relative(root, file)] = n;
   		if (!dry) writeFileSync(file, next);
   	}
   }
   console.log(`${dry ? "[dry] " : ""}rewrote ${total} specifiers in ${Object.keys(perFile).length} files`);
   if (outside.length) console.log(`OUTSIDE src (kept):\n${outside.join("\n")}`);
   ```

   ```sh
   node codemod-aliases.mjs --dry .
   node codemod-aliases.mjs .
   ```

4. Run `pnpm exec biome check --write .`: the imports move into Biome's alias group and are sorted again.
5. Find what is left: `git grep -nE "from ['\"]\.\./|@(common|infra|modules|config|tests|lib|features|components|services|server|providers|styles|assets|routes)\b" -- . ':!standards/migrations'` should print only prose you rewrite by hand. Update your `docs/conventions.md` (an "Imports" section pointing to `docs/standards.md`), `docs/architecture.md`, the README and any example that shows an old alias.
6. Copy the other shared files, `standards/migrations/0006-import-aliases.md` and `standards/manifest.json`, and set `standards.migration` in `package.json` to `"0006"`.

## Check

- `git grep -nE "from ['\"]\.\./" -- src` prints nothing, and `pnpm lint` passes.
- The lint rejects `import x from "../x"` and `import x from "@lib/x"` and accepts `./x` and `@/x`.
- `pnpm check`, `pnpm test:coverage` and `pnpm build` pass; `pnpm test:e2e` passes in a project that has journeys.
- nest: `node dist/main.js` starts and `/health` answers 200, which proves the aliases resolve in the build.
- vite and next: `pnpm dlx shadcn@latest add button --dry-run` resolves the paths from `components.json` without an error about aliases.
- `pnpm standards` passes.
