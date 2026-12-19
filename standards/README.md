# Shared standard

The three boilerplates (`boilerplate-nest`, `boilerplate-next` and `boilerplate-vite`) follow one standard for everything that doesn't depend on the framework. The files that carry it are copies, the same in the three repositories, and `standards/manifest.json` holds the SHA-256 of each one with the stacks it applies to.

## What is shared

Every file listed in `manifest.json`: this folder (the check script and the shared ESLint rules) and the files that have to live elsewhere, such as `docs/testing.md`, `.editorconfig`, `.nvmrc`, `.gitattributes`, `.husky/pre-push` and the pull request template. A file with `"stacks": ["next", "vite"]` exists only in those two.

`.github/workflows/standards.yml` is the same in the three too, but it isn't in the manifest: Dependabot bumps its actions in each repository on its own.

## The checks

- `pnpm check` starts with `pnpm standards`, which fails when a shared file differs from the manifest. A shared file can't change by accident in one repository.
- The `Standards` workflow runs commitlint over every commit of a pull request (except Dependabot's), so a commit made where the `commit-msg` hook isn't installed still gets checked.
- It also runs `node standards/check-standards.mjs --siblings`, which compares this manifest with the other two boilerplates'. On a pull request it compares with the sibling branch of the same name when there is one, and only warns. On `main` and in the weekly run it fails when the three differ, after giving the sibling merges ten minutes to land; if one lands later, re-run the workflow on the `main` that went red (Actions → Standards → Run workflow). It runs only in the boilerplates themselves (`IgrPhillipe/boilerplate-*`), never in an app made from them. It asks git which commit each sibling branch is on and downloads that commit's manifest from GitHub, as data: it runs nothing it downloads and needs no token.

## Changing the standard

1. Make the change in one boilerplate.
2. Add a migration, `standards/migrations/NNNN-<title>.md`, saying what changed, why and how a project takes it (`standards/migrations/README.md`), and set `standards.migration` in `package.json` to its number. On a pull request, the `Standards` workflow fails when a shared file changed and no migration was added.
3. Run `pnpm standards:update`, which rewrites this stack's hashes in the manifest.
4. Copy the changed files, the migration and `standards/manifest.json` to the other two, on a branch with the same name, and run `pnpm standards` there.
5. Open the three pull requests together and merge them together.

## In an app made from a boilerplate

The app keeps `pnpm standards`, so it knows when it drifts from the standard it was made from. `standards.migration` in its `package.json` is the last migration it applied, and `standards.base` the boilerplate commit it last synced from. To take a newer standard, apply the migrations after `standards.migration` in order, copying the shared files and the manifest from the boilerplate of its stack. To leave the standard on purpose, change the file and run `pnpm standards:update`; the app then owns that file.
