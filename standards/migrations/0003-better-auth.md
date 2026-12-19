---

title: Replace Auth.js with Better Auth
stacks: [next]
breaking: true
---

## What changed

Auth.js (`next-auth` v5 beta and `@auth/prisma-adapter`) is gone. Auth now runs on Better Auth (`better-auth` 1.7) with the Prisma adapter and GitHub as the only provider. Sessions now live in the database instead of a JWT cookie:

- Env: `AUTH_SECRET` becomes `BETTER_AUTH_SECRET`; `AUTH_URL` becomes `BETTER_AUTH_URL`, which is now required; `AUTH_GITHUB_ID`/`AUTH_GITHUB_SECRET` become `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET`; `AUTH_TRUST_HOST` is removed. GitHub sign-in stays off until both GitHub keys are set.
- Server: `src/server/auth/config.ts` exports `buildAuthOptions()`, the options shared by the app and the tests. `src/server/auth/index.ts` exports `auth`, `getSession()` and `requireSession()`. `src/server/auth/flows.ts` holds the sign-in and sign-out logic, and `src/server/auth/actions.ts` wraps it as the `signInWithGitHub` and `signOut` server actions. The route handler moves from `src/app/api/auth/[...nextauth]/route.ts` to `src/app/api/auth/[...all]/route.ts`.
- Database: the migration `20261219120000_better_auth` replaces `Session`, `Account` and `VerificationToken` with Better Auth's `Session`, `Account` and `Verification`. `User.emailVerified` becomes a `Boolean`: a verification date turns into `true` and no date turns into `false`. Users and their app columns stay as they were, and each GitHub link moves over to the new `Account` with its tokens. Auth.js sessions are not kept, so everyone has to sign in again.
- `src/proxy.ts` only checks that the session cookie exists (`getSessionCookie`, no database read), so it no longer rejects a forged or expired cookie. The session itself is checked by `requireSession()` (`src/server/auth/session.ts`) in every protected layout, page, server action and data access, and by tRPC's `protectedProcedure`, whose context (`buildCreateContext({ auth, db })`) reads the session with `auth.api.getSession({ headers })`. A layout's check alone protects nothing below it: a page renders and runs alongside its layout, so a page without its own check leaks its output and runs its server code to a visitor with a forged cookie.
- GitHub sign-in is offered only when both GitHub keys are set. Until then the sign-in pages show a note instead of the button, and the action sends the visitor back to `/sign-in` rather than answering 500.
- The session lifetime is set in the app (`SESSION_LIFETIME` in `src/server/auth/config.ts`): 7 days, renewed once a day while in use. Auth.js JWTs lasted 30 days.
- Tests: real sessions come from Better Auth's `testUtils` plugin (`src/tests/fixtures/auth.ts`), not from hand-signed cookies. `buildSessionCookie()` is gone, and `callOverHttp()` now goes through the real context with a `headers` cookie. Journeys get `authenticatedPage`, `signedInUser` and `testAuth` fixtures, and run against their own `<DB_NAME>_e2e` database, which `src/tests/e2e/global-setup.ts` creates for each run. `src/app/protected-pages.spec.ts` fails when a page under a protected prefix doesn't call `requireSession()`. `src/server/auth/config.ts`, `session.ts`, `index.ts`, `flows.ts` and `src/server/trpc/context.ts` are on the sensitive list.
- Scripts: a new `typegen` script runs `next typegen`, and `lint`, `lint:fix`, `lint:eslint` and `type-check` run it first, so ESLint sees the route types (`LayoutProps`, `PageProps`) on a fresh clone.

## Why

The Better Auth team took over Auth.js in September 2025. Since then Auth.js gets security fixes only, and v5 never left beta. Better Auth is maintained and supports Next 16, Prisma 7 and Vitest 5. It also ships test helpers that create real sessions.

## Steps

Every path below is in the `boilerplate-next` repository, at the commit that adds this migration. Where your project changed one of these files, apply the same change to your version instead of copying the file.

The migration deletes data that Better Auth can't use: every Auth.js session, every `VerificationToken`, and every `Account` row whose `type` isn't `oauth` or `oidc`. Accounts of type `email`, `credentials` or `webauthn` (magic links, passwords, passkeys) are dropped, and their users can only sign in again through GitHub. If your project used those providers, set up the Better Auth equivalents (`magicLink`, `emailAndPassword`, the `passkey` plugin) and move their data yourself before step 6. Check what would be lost with `SELECT "type", count(*) FROM "Account" GROUP BY 1;`.

1. Dependencies: run `pnpm remove next-auth @auth/prisma-adapter` and `pnpm add better-auth@^1.7.31`. In `vitest.config.ts`, delete `server: { deps: { inline: ["next-auth"] } }` and its comment, and add `"src/server/auth/config.ts"`, `"src/server/auth/index.ts"`, `"src/server/auth/session.ts"`, `"src/server/auth/flows.ts"` and `"src/server/trpc/context.ts"` to `SENSITIVE_MODULES`. In `package.json`, add `"typegen": "next typegen"` and start `lint`, `lint:fix`, `lint:eslint` and `type-check` with `pnpm typegen && `; without it `pnpm check` fails on a fresh clone once the dashboard layout is copied.
2. Environment, in `.env`, `.env.example` and every deployed environment:
   - rename `AUTH_SECRET` to `BETTER_AUTH_SECRET`, with a new value from `openssl rand -base64 32`;
   - rename `AUTH_URL` to `BETTER_AUTH_URL`, set to the app's public URL (required);
   - rename `AUTH_GITHUB_ID` to `GITHUB_CLIENT_ID` and `AUTH_GITHUB_SECRET` to `GITHUB_CLIENT_SECRET`;
   - delete `AUTH_TRUST_HOST`.

   Copy `src/config/server.ts` (schema, placeholder check and `ServerConfig`), `src/config/server.spec.ts` and `src/tests/fixtures/env.ts`. In `.github/workflows/ci.yml`, both `sed` lines now write `BETTER_AUTH_SECRET`. The GitHub OAuth app needs no change: the callback is still `<BETTER_AUTH_URL>/api/auth/callback/github`.
3. Auth server: copy `src/server/auth/config.ts`, `session.ts`, `index.ts`, `flows.ts` and `actions.ts`. Delete `src/app/api/auth/[...nextauth]/` and copy `src/app/api/auth/[...all]/route.ts`. Copy `src/app/(auth)/sign-in/page.tsx` and `sign-up/page.tsx`: they call `await connection()`, show `<form action={signInWithGitHub}>` only when `GITHUB_SIGN_IN` is true, and show a note otherwise. If you added a provider or an Auth.js callback, move it into `buildAuthOptions()`.
4. Replace your own uses of Auth.js:
   - `auth()` becomes `getSession()`, or `requireSession()` where signed-out users must go to `/sign-in`;
   - the session shape changes: `session.user.id` stays, `session.expires` becomes `session.session.expiresAt`;
   - the `signIn`/`signOut` imports from `@server/auth` become the actions in `@server/auth/actions`;
   - `useSession`, `SessionProvider` or anything else from `next-auth/react` becomes `createAuthClient()` from `better-auth/react`;
   - the `Session` type from `next-auth` becomes `Session` from `@/server/auth`.

   `grep -rn "next-auth\|@auth/" src` must print nothing.
5. Back up the database of every environment before you migrate it: `pg_dump --format=custom --file=pre-better-auth.dump "$DATABASE_URL"`, with `DATABASE_URL` built from the `DB_*` variables (`postgresql://USER:PASSWORD@HOST:PORT/NAME`, without `?schema=public`). To roll back, stop the app, restore the dump into an empty database with `pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" pre-better-auth.dump`, and deploy the previous release (Auth.js). Prisma has no down migrations. Restoring the dump also takes `20261219120000_better_auth` out of `_prisma_migrations`, so a later deploy applies it again.
6. Database: copy the four auth models from `src/server/db/schema.prisma` (`User`, `Session`, `Account`, `Verification`) and keep your own models and your own `User` columns. Copy the folder `src/server/db/migrations/20261219120000_better_auth/`. If you have a migration newer than that timestamp, rename the folder to a later timestamp. If you changed the Auth.js models, adjust its SQL to match. Then run `pnpm db:generate` and `pnpm db:migrate` locally. Deploy the migration and the new code together: the old code can't read the new tables, and every user will have to sign in again. In production, `pnpm db:migrate:deploy` (`prisma migrate deploy`) applies it, after the backup of step 5.
7. Proxy: copy `src/proxy.ts`, then put your own protected prefixes back in `PROTECTED_ROUTES`.
8. Protected code: the proxy no longer verifies the session, and a layout's check doesn't protect its pages. Call `await requireSession()` in **every** protected layout, page, server action and data access, as both `src/app/(app)/dashboard/layout.tsx` and `page.tsx` do. In API code, use `protectedProcedure`. Copy `src/app/protected-pages.spec.ts`, which fails when a page under a protected prefix doesn't call `requireSession()`. Optionally copy the dashboard, whose page has the sign-out button.
9. tRPC: copy `src/server/trpc/context.ts` (`buildCreateContext({ auth, db })` and `createContext`). In `src/server/trpc/index.ts`, `protectedProcedure` now checks `if (!ctx.session)`. In your procedures, `ctx.session.user?.id` becomes `ctx.session.user.id`.
10. Unit and database tests:
    - copy `src/tests/fixtures/auth.ts`, `session.ts` and `trpc.ts`, `src/tests/database.ts` and `src/tests/global-setup.ts`;
    - copy the specs `src/proxy.spec.ts`, `src/server/auth/config.spec.ts`, `session.spec.ts`, `index.spec.ts`, `flows.spec.ts` and `config.db.spec.ts`, `src/server/trpc/index.spec.ts` and `index.db.spec.ts`, `src/server/db/schema.db.spec.ts` and `src/server/db/migrations.db.spec.ts`;
    - where a test used `buildSessionCookie()`, use `signIn(buildTestAuth())`, which returns real `headers` and `cookies`. Where it passed `session` to `callOverHttp()`, pass `headers` and the `auth` they were signed in with.
11. Journeys:
    - copy `src/tests/fixtures/e2e.ts`, `src/tests/e2e/global-setup.ts`, `src/tests/e2e/app.ts` (the new `testAuth`, `signedInUser` and `authenticatedPage` fixtures) and `src/tests/e2e/auth.e2e.ts`;
    - in `playwright.config.ts`, add `globalSetup`, use `APP_URL` and set `webServer` to `reuseExistingServer: false, env: E2E_SERVER_ENV`;
    - in your own journeys, a signed-in test takes `authenticatedPage` (and `signedInUser` to assert on the user), and `GET /api/auth/session` becomes `GET /api/auth/get-session`.
12. Docs: take the Auth section of `docs/architecture.md`, the Better Auth rows of `docs/conventions.md`, and the Session row, sensitive list, fixtures, route table and journey map of `docs/testing-stack.md`. Replace every mention of Auth.js or next-auth in `README.md` and `AGENTS.md`.
13. Copy the shared files and standards/manifest.json from the boilerplate, and set standards.migration to "0003".

## Check

- `pnpm check`, `pnpm test:coverage` (90% per file on the auth modules including `flows.ts`, `src/server/trpc/context.ts` and `src/proxy.ts`), `pnpm build` and, with `pnpm db:up` running and your own `pnpm dev` stopped, `pnpm test:e2e` all pass.
- `pnpm exec prisma migrate diff --from-config-datasource --to-schema src/server/db/schema.prisma --exit-code` says "No difference detected" after `pnpm db:migrate`.
- With `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` set, signing in with GitHub on `pnpm dev` returns to `/`, `/dashboard` shows your e-mail, and "Sign out" goes back to `/sign-in`. A user who existed before the migration signs in to the same `User` row.
- `curl -s localhost:3000/api/auth/get-session` prints `null` when signed out.
- `curl -s -o /dev/null -w "%{http_code}" -H "Cookie: better-auth.session_token=forged" localhost:3000/dashboard` prints `307`, and without `-o /dev/null` the body holds none of the page.
