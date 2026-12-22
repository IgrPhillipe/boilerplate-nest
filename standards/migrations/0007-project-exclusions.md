---

title: Let a project exclude shared files and use its own stack
stacks: [nest, next, vite]
breaking: true
---

## What changed

- `standards.exclude` in `package.json` lists the shared files a project doesn't use or has made its own. The check skips them and prints the list, and `pnpm standards:update` leaves their hashes alone.
- `standards.stack` can name a stack with no boilerplate, such as `expo`. The check then covers only the files that `nest`, `next` and `vite` all share, and says so.
- `src/tests/standards.spec.ts`, a new shared file, tests the check script in `pnpm test`.

## Why

A project could only own a file by rewriting its hash in the manifest, which the next sync overwrote, and a project of another stack couldn't run the check at all.

## Steps

Don't copy anything before step 1: the copy overwrites the files your project owns, and `pnpm standards` stays green afterwards.

1. Find the files your project owns and list them in `standards.exclude`.
   - `standards.base` in `package.json` has to be the boilerplate commit you last synced from. If it is `null` or you don't know it, set it first: take the newest commit in `git log --first-parent main` of the boilerplate whose `standards/manifest.json` lists no migration after your `standards.migration`. `--first-parent` leaves out commits from the middle of a pull request, where shared files had changed before their migration was added.
   - From your project root, with a clone of the boilerplate next to it (here `../boilerplate-nest`) and `<base>` replaced by that commit, run:

     ```sh
     git -C ../boilerplate-nest show <base>:standards/manifest.json | node -e '
     const fs = require("node:fs");
     const read = (path) => JSON.parse(fs.readFileSync(path, "utf8"));
     const base = read(0);
     const own = new Map(read("standards/manifest.json").files.map((file) => [file.path, file.sha256]));
     const { stack } = read("package.json").standards;
     const stacks = Object.keys(base.repositories);
     for (const file of base.files) {
     	const applies = stacks.includes(stack)
     		? file.stacks.includes(stack)
     		: stacks.every((other) => file.stacks.includes(other));
     	if (applies && own.get(file.path) !== file.sha256) console.log(file.path);
     }'
     ```

   - Add to `standards.exclude` every path it prints, plus every file `pnpm standards` reports as changed or missing that you want to keep. `standards/check-standards.mjs` and the migrations can't be excluded: take the boilerplate's.
   - If `pnpm standards` refuses your stack, it can't report the files you changed: compare each shared file with the boilerplate's at `standards.base` by hand (`git diff --no-index`).
2. If your project has a stack of its own, one with no boilerplate: set `standards.stack` to its name, remove from `standards.exclude` any path that isn't listed for all of `nest`, `next` and `vite`, and, if you don't use Vitest, add `src/tests/standards.spec.ts` to it.
3. Copy every shared file except the excluded ones, plus `standards/manifest.json`. The shared files are the paths the new manifest lists for your stack (for a stack of your own, those listed for all three, from any boilerplate). They include `standards/migrations/0007-project-exclusions.md` and the new `src/tests/standards.spec.ts`. For an entry with `"block": true`, such as `AGENTS.md`, copy only the block between the `standards:start` and `standards:end` lines.
4. In a `vite` project that has the new test, `tsconfig.app.json` has no Node types, so move it to the Node project: add `"src/tests/standards.spec.ts"` to the `exclude` of `tsconfig.app.json` and to the `include` of `tsconfig.node.json`.
5. Set `standards.migration` in `package.json` to `"0007"` and `standards.base` to the boilerplate commit you copied from.

## Check

`pnpm check` passes, and `pnpm standards` prints the excluded paths when there are any.
