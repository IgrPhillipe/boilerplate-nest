# Shared standard

The three boilerplates (`boilerplate-nest`, `boilerplate-next` and `boilerplate-vite`) follow one standard for everything that doesn't depend on the framework. The files that carry it are copies, the same in the three repositories, and `standards/manifest.json` holds the SHA-256 of each one with the stacks it applies to.

## What is shared

Every file listed in `manifest.json`: this folder (the check script and the shared ESLint rules) and the files that have to live elsewhere, such as `docs/testing.md`, `.editorconfig`, `.nvmrc`, `.gitattributes`, `.husky/pre-push` and the pull request template. A file with `"stacks": ["next", "vite"]` exists only in those two.

`.github/workflows/standards.yml` is the same in the three too, but it isn't in the manifest: Dependabot bumps its actions in each repository on its own.

## The checks

- `pnpm check` starts with `pnpm standards`, which fails when a shared file differs from the manifest. A shared file can't change by accident in one repository.
- The `Standards` workflow fails on an action that isn't pinned by its commit SHA (`docs/standards.md`, "CI").
- The `Standards` workflow runs commitlint over every commit of a pull request (except Dependabot's), so a commit made where the `commit-msg` hook isn't installed still gets checked.
- It also runs `node standards/check-standards.mjs --siblings`, which compares this manifest with the other two boilerplates'. On a pull request it compares with the sibling branch of the same name when there is one, and only warns. On `main` and in the weekly run it fails when the three differ, after giving the sibling merges ten minutes to land; if one lands later, re-run the workflow on the `main` that went red (Actions → Standards → Run workflow). It runs only in the boilerplates themselves (`IgrPhillipe/boilerplate-*`), never in an app made from them. It asks git which commit each sibling branch is on and downloads that commit's manifest from GitHub, as data: it runs nothing it downloads and needs no token.

## Changing the standard

1. Make the change in one boilerplate.
2. Add a migration, `standards/migrations/NNNN-<title>.md`, saying what changed, why and how a project takes it (`standards/migrations/README.md`), and set `standards.migration` in `package.json` to its number. On a pull request, the `Standards` workflow fails when a shared file changed and no migration was added.
3. Run `pnpm standards:update`, which rewrites this stack's hashes in the manifest.
4. Copy the changed files, the migration and `standards/manifest.json` to the other two, on a branch with the same name, and run `pnpm standards` there.
5. Open the three pull requests together and merge them together.

## In an app made from a boilerplate

The app keeps `pnpm standards`, so it knows when it drifts from the standard it was made from. `standards.migration` in its `package.json` is the last migration it applied, and `standards.base` the boilerplate commit it last synced from. To take a newer standard, use the `sync-boilerplate` skill, or run the pull yourself from an updated boilerplate checkout and then apply the pending migrations:

```sh
pnpm standards:pull ../my-app                  # --stack <stack> if it has no "standards" field
```

The pull:

- copies the shared files of the app's stack and the manifest, with the file modes of the boilerplate, except those in `standards.exclude`; from an entry with `"block": true` it replaces only the shared block;
- sets `standards.base` and adds the `standards` scripts to `package.json`, leaving `standards.migration` to the skill;
- lists the files it replaced although the app had changed or owned them, and those no longer shared, which it never deletes;
- changes nothing when the app or the checkout has uncommitted changes, when a file in its way isn't committed or is a symbolic link, or when the app is a boilerplate or of an unknown stack.

Both fields below are for apps. A boilerplate has `"base": null`, and the check refuses it with exclusions or with another stack, so set `standards.base` in an app before using them.

### Files the app doesn't use or has made its own

List their manifest paths in `standards.exclude`:

```json
"standards": {
	"stack": "next",
	"migration": "0007",
	"base": "<boilerplate commit>",
	"exclude": [".github/dependabot.yml", "docs/testing.md"]
}
```

The check skips these files and prints the list, and `pnpm standards:update` leaves their hashes alone, even when a file is gone. This is how an app leaves the standard on purpose: don't rewrite the manifest with `standards:update` to own a file, because the next sync copies the boilerplate's manifest over it.

The check refuses a list that isn't an array of paths, a path listed twice, a path that isn't in the manifest or that doesn't apply to the app's stack (it would exclude nothing), and a migration or `standards/check-standards.mjs` (without them the check is off). When a newer standard drops a file, remove it from the list too.

### A stack with no boilerplate

`standards.stack` can name a stack that none of the boilerplates covers, such as `expo`, in lowercase letters, digits and hyphens. The check then covers only the files whose `stacks` include all of `nest`, `next` and `vite`, and says so on every run, so read that line: a typo such as `nxt` shows up there as a smaller check. Such an app syncs from any of the three boilerplates, copies only those files and the manifest, and applies the migrations whose `stacks` include all three. `standards.exclude` works the same.
