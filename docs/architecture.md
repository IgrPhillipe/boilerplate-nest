# Architecture

Overview of the architectural decisions for this boilerplate.

---

## Layers

```
┌─────────────────────────────────┐
│   src/main.ts · app.setup.ts    │  Bootstrap, CORS, Swagger, global pipes
├─────────────────────────────────┤
│        src/modules/             │  Domain modules: controller → service → repository interface
├─────────────────────────────────┤
│        src/common/              │  Cross-cutting: decorators, validation, errors, schemas
├─────────────────────────────────┤
│        src/infra/               │  Infrastructure: Prisma client, repository implementations
├─────────────────────────────────┤
│        src/config/              │  Env schema (Zod), read via ConfigService
└─────────────────────────────────┘
```

**Dependency rules:**

- `config/` imports nothing from `src/`, and `common/` imports only `common/`
- `modules/` import `common/`, `config/` and each other's exported pieces (`auth` uses `UsersService` and the user types; `users` uses `LoginAttempts` from `LoginAttemptsModule`, never `AuthModule`, which imports `UsersModule`)
- `infra/` imports `config/`, and the repository interfaces and record types of `modules/` it implements: the adapter depends on the contract, never the reverse
- A module imports `infra/` in one place only: its `*.module.ts`, which binds the repository token to the Prisma implementation. Services, controllers, schemas and mappers never import `infra/` or Prisma
- `main.ts`, `app.module.ts`, `app.setup.ts` and `app.logger.ts` wire everything together. `app.service.ts` injects `PrismaService` for `GET /health/ready`, which has no domain and so no repository

Imports go through the `@/*` alias — see `docs/standards.md`, "Imports".

---

## Entry Point

`src/main.ts` creates the app and calls `configureApp` from `src/app.setup.ts`, which the e2e tests reuse:

- `ConfigModule.forRoot({ validate: validateEnv })` in `AppModule` loads `.env` and validates it before any provider reads it
- Trusts `TRUST_PROXY_HOPS` proxies, so `req.ip` is the address the outermost one of them saw ([deploy.md](deploy.md), "Behind a proxy")
- Sends the security headers of `helmet`, with its defaults, on every response. `/docs` leaves out `upgrade-insecure-requests`, which would make Swagger UI ask for its scripts over HTTPS on a host without it
- Enables CORS from `CORS_ORIGINS` (dev default: `http://localhost:3000` and `http://localhost:5173`)
- Registers the global `SchemaValidationPipe`, which checks every `@Body`, `@Query` and `@Param` against its Zod schema (unknown fields rejected, query and params coerced), and the global `StandardSchemaSerializerInterceptor`, which sends only the fields of each response schema
- Registers the global `AllExceptionsFilter`, which gives every error one body (`docs/conventions.md`, "Errors")
- Sets up Swagger UI at `/docs`, except in production, from the document of `src/openapi.ts`, which `pnpm openapi:export` also writes to `openapi.json`
- Starts the HTTP server on `PORT`
- Stops on SIGTERM: Nest closes the HTTP server, waits for the requests still running, and only then does `PrismaService` disconnect (`onApplicationShutdown`)

---

## Modules

Domain-driven organization. Each module is self-contained.

```
modules/
└── <module>/
    ├── <module>.controller.ts
    ├── <module>.service.ts
    ├── <module>.module.ts
    ├── schemas/
    │   ├── index.ts
    │   └── <name>.schema.ts      # Zod schema + inferred type (create-user, user, login)
    ├── mappers/                  # DTO ↔ repository data ↔ domain (modules that own data)
    ├── guards/                   # module-specific guards (optional)
    ├── strategies/               # Passport strategies (optional)
    ├── types/                    # types other modules use (optional, e.g. auth's AuthenticatedUser)
    └── repositories/             # modules that own data
        ├── index.ts
        ├── <module>.repository.interface.ts   # abstract contract
        ├── <module>.repository.token.ts       # DI injection token
        └── types/
            ├── index.ts
            ├── <entity>.record.ts             # raw DB shape
            └── <entity>.types.ts              # domain types
```

`users` has the whole scaffold. `auth` owns no table, so it has no `repositories/` or `mappers/`: it reads users through `UsersService`.

Rules:

- Controllers only handle HTTP (take the input their schemas validated, call the service, return what the response schema serializes)
- Services contain business logic — no Prisma imports
- Repository interface lives in the module; Prisma implementation lives in `infra/`
- Modules provide the repository via DI token; swap the implementation without touching business logic

---

## Infrastructure

Prisma implementation in `src/infra/prisma/`:

```
infra/
└── prisma/
    ├── prisma.module.ts         # global PrismaModule
    ├── prisma.service.ts        # PrismaClient wrapper (OnModuleInit/OnApplicationShutdown)
    ├── schema.prisma            # Prisma schema
    ├── adapter.ts               # connection pool and driver adapter of a database URL
    ├── timeouts.ts              # how long to wait for the database
    ├── seed.ts                  # pnpm db:seed: creates the admin user
    ├── migrations/              # Prisma migration files
    ├── generated/               # Prisma client (pnpm db:generate, gitignored)
    └── repositories/
        ├── index.ts
        └── <module>.prisma.repository.ts   # implements module interface
```

`PrismaModule` is global — import it once in `AppModule`, inject `PrismaService` anywhere.

Tables and columns keep the Prisma model and field names (`User`, `createdAt`), with no `@@map` or `@map`, so raw SQL quotes them: `"User"`, `"deletedAt"`.

Users are soft-deleted (`deletedAt`). Email uniqueness is a partial unique index (`WHERE "deletedAt" IS NULL`, Prisma's `partialIndexes` preview), so a deleted user's email can be registered again.

Emails are stored without spaces around them and with `A` to `Z` in lower case (`normalizeEmail`, `src/common/utils/`), so that index also refuses two emails that differ only in that. The `CHECK` constraint `User_email_normalized_check` has the same rule in SQL and stops a write that skips the function. Prisma can't declare a `CHECK`, so it is only in the migration; `prisma migrate diff` ignores it, while an index on `lower(email)` would show as drift.

### Database timeouts

A database that stops answering without closing its connections would hold the pool (10 connections) forever. These limits, in `timeouts.ts`, give it back, so the app recovers by itself:

- **`CONNECT_TIMEOUT_MS`, 5 seconds:** how long a request waits for a connection, whether a new one is opening or the pool is full. Past it, the request gets a 500
- **`SILENCE_TIMEOUT_MS`, 30 seconds:** how long a connection may pass no data before the app closes it. This also cuts a slow query that sends nothing back for that long, such as a heavy report, and a transaction left idle, and the request gets a 500. Postgres rolls an open `$transaction` back, but **a single write may still finish and be saved after the 500**: closing the connection doesn't stop it, so check before sending it again. **Raise the limit when a query needs longer.** The Prisma CLI has its own connection, so migrations aren't cut
- **`READINESS_TIMEOUT_MS`, 2 seconds:** how long `GET /health/ready` waits. Requests share one check, on one connection of the app's pool, and a check that hangs closes that connection

Stopping the app waits for the queries that are running, so during an outage it can take over 30 seconds after SIGTERM. `docker-compose.yml` gives it 40 (`stop_grace_period`; [deploy.md](deploy.md), "Docker").

---

## Common

Cross-cutting concerns in `src/common/`:

```
common/
├── decorators/
│   ├── current-user.decorator.ts   # @CurrentUser() — the authenticated user (or one field)
│   ├── public.decorator.ts         # @Public() — skips JWT guard
│   └── roles.decorator.ts          # @Roles(...) — checked by RolesGuard
├── errors/                         # ErrorCode, DomainException, field issues from Zod, the error schema
├── filters/                        # AllExceptionsFilter: the error body, Prisma errors → 409/404
├── interceptors/                   # response interceptors (empty for now)
├── middlewares/                    # NestJS middlewares (empty for now)
├── pipes/                          # SchemaValidationPipe and its 400, findUnvalidatedParams, findUnserializedHandlers
├── schemas/                        # shared Zod schemas (dateTimeSchema, textSchema)
├── utils/                          # shared pure helpers (normalizeEmail)
└── index.ts
```

Import via `@/common/*`.

---

## Auth

JWT-based auth with access + refresh token flow in `src/modules/auth/`:

- **Login** — `AuthService.validateUser` looks the email up in its stored form, so its case and the spaces around it don't matter, and checks the password with Argon2. Unknown emails are verified against a dummy hash so response time does not reveal them. Failed logins are limited, see below
- **JWT access strategy** — protects all routes by default (global `JwtAuthGuard`). It loads the user on every request, so tokens of deleted users stop working and the email in the token is never compared with the database, and puts `{ userId, email, role }` on the request
- **JWT refresh strategy** — used only on the refresh endpoint. Refresh tokens are stored hashed and rotated on every refresh; each token carries a random `jti`
- **Roles** — `RolesGuard` runs after the JWT guard and enforces `@Roles(Role.ADMIN)`. Creating and listing users is admin-only. Admins can read, update or delete anyone; users only themselves, and they cannot change roles. `GET /users/:id` refuses another account with a 403 before looking it up, so the answer doesn't tell whether the id exists
- **Your own password and email** — `PATCH /users/me/password` and `PATCH /users/me/email` ask for the current password and count a wrong one as a failed login, see below. A wrong one is a 400 `INVALID_CREDENTIALS`, never a 401, which a client reads as an access token to refresh. `PUT /users/:id` takes neither field and answers 400 to both
- **Another person's password and email** — `PATCH /users/:id/password` and `PATCH /users/:id/email` are admin-only and need no current password. They answer 403 on the admin's own id, which changes with `PATCH /users/me/password` and `PATCH /users/me/email` and the current password. That doesn't contain a stolen admin session, which can create a second admin and set the first one's password from there
- **What a new password ends** — the stored refresh token, in the same write as the hash. **The access token stays valid until it expires** (`JWT_ACCESS_EXPIRES_IN`), so keep that short. A new email ends nothing
- **Changes at the same time** — a change to your own password or email is saved only while the stored hash is still the one the current password was checked against. Of two sent together, the second is a 400 `INVALID_CREDENTIALS`, and so is one that an admin's reset overtakes. What an admin sets on another account isn't compared: of two resets of one password, or two changes of one email, the last one wins. A login or a refresh saves its refresh token under the same condition, and only while the account isn't deleted: one that a new password or a deletion overtakes is a 401, so no session outlives either
- `@Public()` decorator opts a route out of JWT protection
- `@CurrentUser()` injects the authenticated user in controllers

### Failed login limit

`LoginAttempts` (`login-attempts.service.ts`) runs a password check, of the login or of a change to your own password or email, and counts its failures twice, in windows of 15 minutes that start at the first failure:

- **Per email and address:** 10 failures (`LOGIN_FAILURE_LIMIT`). A success clears them. The email is in its stored form, so its case and the spaces around it don't start a new count. The count belongs to the email used, so it doesn't follow an account whose email changes
- **Per address, over every email:** `LOGIN_FAILURE_LIMIT_PER_IP`, 100 by default. A success doesn't clear them, or one valid account would reset the limit

Past either one, the answer is 429 `TOO_MANY_REQUESTS` with `Retry-After`, even for the right password.

- An attempt still being checked takes a place, so guesses sent together don't pass the limit. A check that throws counts nothing
- An IPv6 client counts as its /64, which one client usually owns whole
- An unknown email counts like a known one, so the limit doesn't reveal which exist
- The count starts after the body is validated: a missing or malformed email answers 400, checks no password and counts nothing
- One email guessed from many addresses isn't limited, since a limit per email alone would let anyone lock an account
- The counts are in the memory of **one instance**. With several, each allows the whole limit, and a restart forgets it: move the counts to a shared store, such as Redis, when that matters. Each count keeps at most 100,000 keys and drops the oldest past that

`LoginAttemptsModule` exports the service, so another module that checks a password can import it and share the counts without importing `AuthModule`. `UsersModule` does: failures on `PATCH /users/me/password` and `PATCH /users/me/email` block the login and the other way round. Document the 429 of such a route with `@ApiTooManyAttempts()`.

---

## Config

Environment variables are validated in `src/config/config.ts` with Zod (`validateEnv`) when `ConfigModule` loads `.env`. Read them through `ConfigService<Env, true>`, injected or in `registerAsync`/`forRootAsync` factories:

```typescript
import type { Env } from "@/config";

constructor(private readonly config: ConfigService<Env, true>) {}

this.config.get("PORT", { infer: true }); // number
this.config.get("DATABASE_URL", { infer: true }); // DATABASE_URL, or built from DB_*
```

Never read `process.env` directly outside of `config.ts`, and never read config at module load: decorators run before `.env` is loaded.

JWT secrets must be at least 32 characters and differ from each other; in production, placeholders such as the `.env.example` values are refused. The token lifetimes need a unit and at least one second.

`config.ts` resolves the database connection once, for the app (`validateEnv`), the seed (`validateSeedEnv`) and the Prisma CLI (`databaseUrlFrom`, in `prisma.config.ts`), with `DB_SSL_MODE` and `DB_SSL_CA` applied to the URL. The CLI gets its own spelling: its engine accepts any certificate unless the URL says `sslaccept=strict`, and takes the CA from `sslcert`, while `pg` takes it from `sslrootcert`. Prisma Studio runs on another driver (`postgres`), so `databaseUrlFrom` tells it apart by the arguments and gives it a third spelling, with the private CA trusted by the Studio process; the URL never goes in the arguments. `createPrismaAdapter` (`src/infra/prisma/adapter.ts`) passes the `?schema=` of the URL to the client.

The seed script normalizes `ADMIN_EMAIL` like any other email and validates it and `ADMIN_PASSWORD` with `validateSeedEnv`, which refuses the `.env.example` password unless `NODE_ENV` is `development` or `test`.

---

## Tests

Contract tests exercise each route from request to database; rule tests cover only the sensitive list (auth, tokens and secrets, persistence, validation, rate limits). The standard is [docs/testing.md](testing.md), and the route table is in [docs/testing-stack.md](testing-stack.md).

```
src/
  **/*.spec.ts           # rule tests, next to the source
  tests/
    setup.ts             # fixed clock for every test
    e2e/<module>.e2e.ts  # contract tests (Vitest + Supertest) against the Docker Postgres
    e2e/app.ts           # createTestApp, reset, login, signIn
    e2e/global-setup.ts  # creates and migrates the test database
    fixtures/            # data builders, NOW, a valid env
```

The contract tests boot the real `AppModule` with `configureApp`, and use their own database (`<DB_NAME>_e2e`), which `src/tests/e2e/global-setup.ts` creates and migrates. Start Postgres with `pnpm db:up` first. `src/tests/` and `*.spec.ts` stay out of `dist`.

| Type     | Runner                | Command              |
| -------- | --------------------- | -------------------- |
| Rule     | Vitest project `unit` | `pnpm test`          |
| Contract | Vitest project `e2e`  | `pnpm test:e2e`      |
| Coverage | Both, with thresholds | `pnpm test:coverage` |
