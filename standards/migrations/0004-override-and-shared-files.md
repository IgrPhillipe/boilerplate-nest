---

title: Require override and share the repository files
stacks: [nest, next, vite]
breaking: false
---

## What changed

- `standards/tsconfig.base.json` turns on `noImplicitOverride`: a class member that replaces one from its base class needs the `override` keyword.
- `standards/biome.base.json` and each `biome.json` point `$schema` at Biome 2.6.11, the version the boilerplates install.
- `docs/standards.md` becomes the project-wide standard. New sections: git hooks, functions, environment variables, errors, logs, testing, and how to update a project made from a boilerplate.
- New shared files: `CLAUDE.md`, which only imports `AGENTS.md` for Claude Code; `.gitignore`, one file for the three stacks; `.vscode/settings.json`, which makes Biome the formatter, runs ESLint on TypeScript and uses the workspace TypeScript.
- Each boilerplate's README has a "Maintaining this template" section. READMEs aren't shared: a project keeps its own and needs no change.

## Why

The compiler now catches a method that stops overriding anything after a base class changes. The rules that hold in every stack (functions, environment variables, errors, logs) are now written down once, not left to each stack's conventions. The three boilerplates ignored different files and had their own editor settings; now they share one of each, and Claude Code reads the same `AGENTS.md` as the other agents.

## Steps

Copy each file from the boilerplate of your stack, at the commit that adds this migration.

1. Copy `standards/tsconfig.base.json` and run `pnpm type-check`. Add `override` to each member it reports (error TS4114), for example `override canActivate(context: ExecutionContext)` in a guard that extends `AuthGuard`. If a member is reported as overriding nothing (TS4113), remove `override` or the member.
2. Copy `standards/biome.base.json`, and set `$schema` in your `biome.json` to `https://biomejs.dev/schemas/2.6.11/schema.json`. Run `pnpm add -D --save-exact @biomejs/biome@2.6.11` if you are on an older Biome.
3. Copy `docs/standards.md`. Where your project breaks one of its new rules, fix the code or record the exception in `docs/conventions.md`.
4. Copy `CLAUDE.md`. If you have one with your own content, move that content into `AGENTS.md` first.
5. Copy `.gitignore`. If yours ignored something the shared file doesn't, put those lines in a `.gitignore` inside the folder they concern, or keep them in the root file and run `pnpm standards:update`, which makes the file your project's own. Then run `git ls-files -ci --exclude-standard`: it must print nothing, or a tracked file is now ignored.
6. Copy `.vscode/settings.json`. Keep your `.vscode/extensions.json`, but make sure it recommends `biomejs.biome` and `dbaeumer.vscode-eslint`.
7. Copy `standards/migrations/0004-override-and-shared-files.md` and `standards/manifest.json`, and set `standards.migration` in `package.json` to `"0004"`.

## Check

`pnpm check` and `pnpm build` pass, and Biome prints no "schema version does not match" notice. `git ls-files -ci --exclude-standard` prints nothing, and `git status --ignored` lists `node_modules/`, `.env` and your build output as ignored.
