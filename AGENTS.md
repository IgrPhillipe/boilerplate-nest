# AGENTS.md

NestJS 12 API with Prisma 7 and JWT auth. Structure and conventions: `docs/architecture.md` and `docs/conventions.md`.

<!-- standards:start (shared by the boilerplates; change it in the three together, see standards/README.md) -->
## Shared rules

- Everything in the repository is in English: code, comments, docs, commit messages, pull requests.
- Commits follow Conventional Commits, `type(scope): summary`, with the types in `commitlint.config.mjs`. Subject only, at most 72 characters, imperative, lowercase first word, no trailing period, never a body or a trailer, one logical change per commit. The `commit-msg` hook checks it; never bypass it with `--no-verify`.
- Never add a `Co-authored-by` trailer or a "Generated with" line, in commits or in pull requests.
- Before you say a change is done, run `pnpm check`, and `pnpm test:e2e` when it touches a journey or an API contract.
- Tests follow `docs/testing.md`; how this stack meets it is in `docs/testing-stack.md`.
- Add a test only when the table in `docs/testing.md` asks for it, and stay within its limit.
- The project-wide conventions are in `docs/standards.md`; the ones of this stack in `docs/conventions.md` and `docs/architecture.md`.
- A file listed in `standards/manifest.json` is shared by the three boilerplates: change it in all three together, never in one, and add a migration (`standards/migrations/README.md`).
- A project made from a boilerplate takes a newer standard with the `sync-boilerplate` skill.
<!-- standards:end -->
