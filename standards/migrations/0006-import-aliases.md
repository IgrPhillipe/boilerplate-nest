---

title: Import everything through the @ alias
stacks: [nest, next, vite]
breaking: true
---

## What changed

- The only import alias is `@/*`, which is `./src/*`, in the three boilerplates. nest drops `@common`, `@infra`, `@modules`, `@config` and `@tests`; next and vite drop `@components`, `@features`, `@config`, `@lib`, `@services`, `@providers`, `@styles`, `@assets` and, in next, `@server` and, in vite, `@routes`.
- `../` is forbidden; `./` stays for a sibling file or a barrel. Generated code (the Prisma client, shadcn's `components/ui/`, `routeTree.gen.ts`) is outside the rule.
- `standards/eslint.base.mjs` exports `IMPORT_PATTERNS` and `IMPORT_SYNTAX` and turns on `no-restricted-imports` and `no-restricted-syntax` with them. The first covers `import` and `export ... from`; the second covers `import()`, `import("...")` types, `require` and the paths of `vi.*` and `jest.*` calls, and also `./../x`. `standards/eslint.tests.mjs` spreads both into its own rules for test files and journeys (in flat config the last rule wins, so a stack's own rule has to include them). next and vite exempt `src/components/ui/**`, which shadcn writes.
- vite's root `tsconfig.json` now has `compilerOptions.paths`, so the shadcn CLI resolves the alias; `components.json` in next and vite lists `@/components`, `@/lib/utils`, `@/components/ui`, `@/lib` and `@/features/shared/hooks`.
- `docs/standards.md` has an "Imports" section; each `docs/conventions.md` has a short "Imports" section in place of "Path Aliases".

## Why

Three stacks had three alias sets (five in nest, ten in next, eleven in vite), and the docs and the code disagreed on which to use. Next and vite already had `@/*` next to the others, and shadcn writes `@/components/ui/...` itself. One alias keeps an import the same when a file moves, needs one line in each config, and gives the lint one rule to check.

## Steps

1. Copy `standards/eslint.base.mjs`, `standards/eslint.tests.mjs` and `docs/standards.md`. If your `eslint.config.mjs` has a `no-restricted-imports` of its own, import `IMPORT_PATTERNS` from `./standards/eslint.base.mjs` and put it in that rule's `patterns`; if it has a `no-restricted-syntax` of its own, spread `IMPORT_SYNTAX` into it. The last rule wins, so a rule of your own replaces the shared one. In next and vite, add `{ files: ["src/components/ui/**/*.{ts,tsx}"], rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" } }` after `baseRules(...)`.
2. Leave only `@/*` in the configs:
   - every `tsconfig*.json`: `"paths": { "@/*": ["./src/*"] }`. vite also needs it in the root `tsconfig.json` (`"compilerOptions": { "paths": { "@/*": ["./src/*"] } }`, next to `files` and `references`), or the shadcn CLI can't find the alias.
   - next and vite: in `vitest.config.ts` (and `vite.config.ts` for vite) keep `"@": resolve(import.meta.dirname, "src")` and delete the other `resolve.alias` entries. nest's Vitest reads `tsconfig.json` (`resolve: { tsconfigPaths: true }`), so it needs nothing.
   - next and vite: in `components.json`, `aliases` become `"components": "@/components"`, `"utils": "@/lib/utils"`, `"ui": "@/components/ui"`, `"lib": "@/lib"`, `"hooks": "@/features/shared/hooks"`.
3. Save the script below as `codemod-aliases.mjs` outside the project (or delete it afterwards) and run it from the project root, first with `--dry`. It rewrites only files under `src`, because a plain-node script can't resolve `@/`: static imports, `export ... from`, `import()` (also with a comment before the path), `import type`, `require` and `vi.mock`, `vi.importActual` and the like (also with a type argument, `vi.mock<typeof import("../x")>("../x")`). A per-folder alias becomes `@/<folder>`, and a `../` path that resolves inside `src` becomes `@/<path from src>`. It skips `node_modules`, `dist`, `.next`, `generated` and `*.gen.ts`, and it leaves alone npm scopes (`@nestjs/`, `@prisma/`, `@tanstack/`), an old-alias name that is a package in your `package.json` (`@config/x`, `@server/x`), and text in comments and strings. It prints under `CHECK BY HAND` what it did not change: a file outside `src` (a script, a config) that uses an old alias or a `../` into `src`, and a `../` that points outside `src`. Fix those by hand with the smallest exception (a `./`, or a path the tool that runs the file can resolve). If your project has aliases of its own, pass them: `--aliases name1,name2`, folder names without the `@`.

   ```js
   // Usage: node codemod.mjs [--dry] [--aliases a,b,c] [dir]
   // Rewrites per-folder aliases and "../" specifiers that resolve inside src/ to "@/...".
   // Only files under src/ are rewritten: plain-node scripts can't resolve "@/".
   // Files outside src/ that use an old alias or a "../" into src/ are only listed.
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

   // A package of that name wins over an alias: "@config/x" stays if package.json lists it.
   const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
   const packages = new Set(
   	["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap((k) => Object.keys(pkg[k] ?? {})),
   );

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
   const isPackage = (spec) => packages.has(spec.split("/").slice(0, 2).join("/"));
   const outside = [];
   let total = 0;
   const perFile = {};

   // Returns the new specifier, or the same one when it stays. `rewrite` is false
   // outside src/: the file is only reported.
   const convert = (spec, file, rewrite) => {
   	const label = () => `${relative(root, file)}: ${spec}`;
   	if (aliasRe.test(spec) && !isPackage(spec)) {
   		if (rewrite) return spec.replace(aliasRe, "@/$1");
   		outside.push(label());
   		return spec;
   	}
   	if (spec.startsWith("../") || spec.startsWith("./../") || spec === "..") {
   		const rel = relative(src, resolve(dirname(file), spec));
   		if (rel.startsWith("..") || rel === "") {
   			if (rewrite) outside.push(label());
   			return spec;
   		}
   		if (rewrite) return `@/${rel.split(sep).join("/")}`;
   		outside.push(label());
   	}
   	return spec;
   };

   // 1 for every character that is code: not in a comment, a string or a template
   // text, so a quoted `from "../x"` is never rewritten.
   const codeMask = (t) => {
   	const mask = new Uint8Array(t.length);
   	const braces = [];
   	let depth = 0;
   	let inTemplate = false;
   	let i = 0;
   	while (i < t.length) {
   		const c = t[i];
   		const d = t[i + 1];
   		if (inTemplate) {
   			if (c === "\\") i += 2;
   			else if (c === "`") {
   				inTemplate = false;
   				i++;
   			} else if (c === "$" && d === "{") {
   				braces.push(depth++);
   				inTemplate = false;
   				i += 2;
   			} else i++;
   			continue;
   		}
   		if (c === "/" && d === "/") {
   			while (i < t.length && t[i] !== "\n") i++;
   			continue;
   		}
   		if (c === "/" && d === "*") {
   			const end = t.indexOf("*/", i + 2);
   			i = end === -1 ? t.length : end + 2;
   			continue;
   		}
   		if (c === '"' || c === "'") {
   			i++;
   			while (i < t.length && t[i] !== c && t[i] !== "\n") i += t[i] === "\\" ? 2 : 1;
   			i++;
   			continue;
   		}
   		if (c === "`") {
   			inTemplate = true;
   			i++;
   			continue;
   		}
   		if (c === "{") depth++;
   		else if (c === "}") {
   			depth--;
   			if (braces.length && braces.at(-1) === depth) {
   				braces.pop();
   				inTemplate = true;
   				i++;
   				continue;
   			}
   		}
   		mask[i++] = 1;
   	}
   	return mask;
   };

   const S = String.raw`(?<q>["'])(?<spec>[^"'\n]+)\k<q>`;
   const COMMENTS = String.raw`(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*`;
   const GENERIC = String.raw`(?:<(?:[^<>()]|\([^()]*\))*>)?`;
   const patterns = [
   	new RegExp(String.raw`(\bfrom\s*)${S}`, "g"),
   	new RegExp(String.raw`(\bimport\s*)${S}`, "g"),
   	new RegExp(String.raw`(\b(?:import|require)\s*\(\s*${COMMENTS})${S}`, "g"),
   	// Its own pattern: the type argument may hold an import("...") that the one above rewrites.
   	new RegExp(String.raw`(\b(?:vi\.(?:mock|doMock|unmock|doUnmock|importActual|importMock)|jest\.(?:mock|requireActual))\s*${GENERIC}\(\s*${COMMENTS})${S}`, "g"),
   ];

   for (const file of walk(root)) {
   	const rewrite = file.startsWith(src + sep);
   	const text = readFileSync(file, "utf8");
   	const code = codeMask(text);
   	const edits = new Map();
   	for (const re of patterns) {
   		for (const m of text.matchAll(re)) {
   			if (!code[m.index]) continue;
   			const { q, spec } = m.groups;
   			const out = convert(spec, file, rewrite);
   			if (out === spec) continue;
   			edits.set(m.index + m[0].length - spec.length - q.length, [spec, out]);
   		}
   	}
   	if (!edits.size) continue;
   	let next = text;
   	for (const [at, [spec, out]] of [...edits].sort((a, b) => b[0] - a[0])) {
   		next = next.slice(0, at) + out + next.slice(at + spec.length);
   	}
   	total += edits.size;
   	perFile[relative(root, file)] = edits.size;
   	if (!dry) writeFileSync(file, next);
   }
   console.log(`${dry ? "[dry] " : ""}rewrote ${total} specifiers in ${Object.keys(perFile).length} files`);
   if (outside.length) console.log(`CHECK BY HAND (not changed: outside src/, or a ../ that leaves src/):\n${outside.join("\n")}`);
   ```

   ```sh
   node codemod-aliases.mjs --dry .
   node codemod-aliases.mjs .
   ```

4. Run `pnpm exec biome check --write .`: the imports move into Biome's alias group and are sorted again.
5. Find what is left: `git grep -nE "['\"](\./)*\.\./|['\"]@(common|infra|modules|config|tests|lib|features|components|services|server|providers|styles|assets|routes|hooks)(/|['\"])" -- . ':!standards/migrations' ':!pnpm-lock.yaml'` should print only prose you rewrite by hand and a package that has the name of an old alias. Update your `docs/conventions.md` (an "Imports" section pointing to `docs/standards.md`), `docs/architecture.md`, the README and any example that shows an old alias.
6. Copy the other shared files, `standards/migrations/0006-import-aliases.md` and `standards/manifest.json`, and set `standards.migration` in `package.json` to `"0006"`.

## Check

- `git grep -nE "['\"](\./)*\.\./" -- src` prints nothing, and `pnpm lint` passes.
- The lint rejects `../x`, `./../x` and `@lib/x` in `import ... from`, `export ... from`, `import("...")`, `typeof import("...")`, `require`, `vi.mock` and `vi.importActual`, in an app file, a spec and a journey, and accepts `./x` and `@/x`. A file in `src/components/ui` (next, vite) is exempt.
- `pnpm check`, `pnpm test:coverage` and `pnpm build` pass; `pnpm test:e2e` passes in a project that has journeys.
- nest: `node dist/main.js` starts and `/health` answers 200, which proves the aliases resolve in the build.
- vite and next: `pnpm dlx shadcn@latest add button --dry-run` resolves the paths from `components.json` without an error about aliases.
- `pnpm standards` passes.
