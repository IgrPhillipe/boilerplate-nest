# boilerplate-nest

NestJS 11 backend boilerplate. Opinionated stack, conventions documented, ready to extend.

**Stack:** NestJS 11 · Prisma 7 · PostgreSQL · Passport JWT · Swagger · Zod · Vitest · Biome · Docker

---

## Getting started

```bash
cp .env.example .env
# Fill in DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and remaining vars

pnpm install
pnpm db:up        # start dockerized Postgres (detached)
pnpm db:migrate   # apply Prisma migrations
pnpm db:generate  # generate Prisma client
pnpm dev          # http://localhost:<PORT>
pnpm build
pnpm lint         # biome + eslint
pnpm validate     # format + lint:fix + type-check
```

Copy `.env.example` to `.env` and set:

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `PORT` | Yes | HTTP server port |
| `JWT_ACCESS_SECRET` | Yes | Access token signing secret |
| `JWT_REFRESH_SECRET` | Yes | Refresh token signing secret |
| `JWT_ACCESS_EXPIRES_IN` | Yes | Access token TTL (e.g. `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | Yes | Refresh token TTL (e.g. `7d`) |
| `API_TITLE` | Yes | Swagger UI title |
| `API_VERSION` | Yes | Swagger UI version |
| `API_DESCRIPTION` | Yes | Swagger UI description |
| `API_SERVER_URL` | Yes | Swagger server URL |
| `API_SERVER_TITLE` | Yes | Swagger server title |
| `NODE_ENV` | No (default: `development`) | Runtime environment |

Env vars are validated at startup via `src/config/config.ts` — see [architecture.md](docs/architecture.md).

---

## Database

A local PostgreSQL instance is provided via Docker Compose ([`docker-compose.yml`](docker-compose.yml)), preconfigured to match the default `DATABASE_URL`.

```bash
pnpm db:up        # start dockerized Postgres (detached)
pnpm db:migrate   # apply Prisma migrations
pnpm db:generate  # regenerate Prisma client after schema changes
pnpm db:studio    # open Prisma Studio
pnpm docker:up    # build and start the full app (api + db)
pnpm docker:down  # stop all containers
```

Data persists across restarts in the `postgres-data` named volume.

---

## Docs

| File | Contents |
|------|----------|
| [`docs/architecture.md`](docs/architecture.md) | Layer diagram, module structure, infra, auth, repository pattern |
| [`docs/conventions.md`](docs/conventions.md) | Naming, file structure, module scaffold, DTO patterns |

**Layout:** `src/modules/` (domain modules) · `src/infra/` (Prisma, repositories) · `src/common/` (decorators, filters, interceptors) · `src/config/` (validated env vars)

---

## Project structure

```
src/
  modules/          Domain modules (controller + service + module + dto + guards + strategies)
  infra/
    prisma/         PrismaService, schema, migrations, repository implementations
  common/           Shared cross-cutting: decorators, filters, interceptors, middlewares
  config/           Validated env vars (ApiConfig + Zod schema)
  main.ts           Bootstrap, Swagger setup, global pipes
test/               e2e tests (Vitest)
```

---

## Tech notes

- **Repository pattern** — module defines the interface + injection token; `infra/prisma/repositories/` provides the implementation. Swap the implementation without touching business logic.
- **Zod config** — `ApiConfig.bootstrap(process.env)` validates all env vars at startup and assigns them as static properties. Import `ApiConfig` anywhere; never read `process.env` directly.
- **Swagger** — fully annotated via `@nestjs/swagger` decorators. Available at `/api/docs` in development.
- **Argon2** — password hashing via `@node-rs/argon2` (native bindings, faster than `bcrypt`).
- **Biome** handles formatting + fast linting; ESLint adds NestJS-specific rules on top.
- **Vitest** replaces Jest — same API, faster execution.
