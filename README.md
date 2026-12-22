# Boilerplate Nest

Starter template for NestJS REST APIs. It comes with JWT authentication, a users module built on the repository pattern, Swagger docs, a Dockerized PostgreSQL database, linting and AI-agent configuration already wired up, so a new API starts from working conventions instead of an empty folder.

## Features

- Email and password login (the case of the email doesn't matter) with Argon2 hashing and JWT access and refresh tokens (`POST /auth/login`, `/auth/refresh`, `/auth/logout`), with refresh tokens rotated and stored hashed, and a limit on failed logins per email and per address, which wrong current passwords count towards. A global JWT guard protects every route; `@Public()` opts one out (login, refresh and the health routes are public)
- `USER` and `ADMIN` roles: admins create, list and manage anyone, users can read, update or delete only their own account (`GET /users/me`)
- Password and email changes on their own routes: `PATCH /users/me/password` and `PATCH /users/me/email` ask for the current password, and admins set another person's with `PATCH /users/:id/password`. A new password ends the refresh token; the access token lasts until it expires
- Users CRUD with pagination (`{ data, total }`, up to 100 per page) and search, using a repository interface and injection token in the module and a Prisma implementation in `src/infra/`
- Swagger UI at `/docs` with bearer auth (outside production), and two health routes: `GET /health` (the process answers) and `GET /health/ready` (the database answers too)
- Security headers on every response with `helmet`
- Environment variables validated with Zod at startup (`src/config/config.ts`) and read through `ConfigService`
- Request validation and response serialization with Zod schemas (unknown fields rejected, secrets never sent), one error body (`{ statusCode, code, message, details }`) with Prisma errors mapped to 404/409, a committed `openapi.json` checked in CI, structured logging with pino and CORS from `CORS_ORIGINS`
- Prisma migrations, a seed script that creates an admin user, a multi-stage Dockerfile that runs as a non-root user with production dependencies only and a Docker Compose setup for the API and database

## Tech Stack

- **Backend:** NestJS 12, TypeScript 6, Passport JWT, `helmet`, Zod, pino
- **Database:** PostgreSQL 17, Prisma 7 with the `pg` driver adapter
- **Testing:** Vitest, Supertest
- **Tooling:** Biome, ESLint, Husky, EditorConfig, Docker, pnpm, GitHub Actions CI, Dependabot
- **AI tooling:** agent skills in `.agents/skills/` (linked into `.claude/skills/` for Claude Code), pinned in `skills-lock.json`. Some skills include Python helper scripts, which is why GitHub lists Python as a language.

## Getting Started

### Prerequisites

- Node.js 26 (see `.nvmrc`; the Docker image uses `node:26-alpine`)
- pnpm 12 (pinned in `package.json`; Node 26 no longer ships corepack, so `npm install --global corepack@latest && corepack enable` picks it up)
- Docker, for the local PostgreSQL database

### Installation

Create a new repository from this template with **Use this template** on GitHub, or with the GitHub CLI:

```bash
gh repo create <your-api> --template IgrPhillipe/boilerplate-nest --private --clone
cd <your-api>
pnpm install
cp .env.example .env
```

Then rename the package in `package.json`, set new JWT secrets (`openssl rand -base64 48`, one per secret) and Swagger metadata in `.env`, and add your own modules next to `auth` and `users`. To work on the template itself:

```bash
git clone git@github.com:IgrPhillipe/boilerplate-nest.git
cd boilerplate-nest
pnpm install
cp .env.example .env
```

`.env` holds the port and `NODE_ENV`, the database connection (`DB_*`, also used by the Docker Postgres service; change `DB_PORT` if 5432 is taken), the JWT secrets and lifetimes, the number of proxies in front of the app, the failed login limit, the CORS origins, the seed admin credentials (`ADMIN_*`) and, optionally, the Swagger metadata (`API_*`).

A token lifetime (`JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`) is a number with a unit, such as `900s`, `15m` or `7d`, of at least one second. Anything else, a bare number included, stops the start.

The JWT secrets must be at least 32 characters and different from each other. The `.env.example` placeholders work in development, but the app refuses to start with them when `NODE_ENV=production`.

### Database connection

The app, the seed and the Prisma CLI connect to the same database: `DATABASE_URL` when it is set, and the `DB_*` variables otherwise. The database is one host and port: unix sockets written with an empty host and host lists aren't supported. `DATABASE_URL` must name the database, and neither that name nor `DB_NAME` can hold `#`, `?` or `/`. `DB_HOST` takes a name or an IP address; Prisma Studio doesn't reach an IPv6 address. Set SSL with `DB_SSL_MODE`, whichever of the two you use:

| `DB_SSL_MODE` | Connection                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `verify-full` | Encrypted, and the server certificate and host name are checked. Use this in production                                  |
| `no-verify`   | Encrypted, without checking the certificate, so it can be intercepted                                                    |
| `disable`     | No SSL                                                                                                                   |
| unset         | The SSL settings of `DATABASE_URL` (`sslmode=require` checks the certificate); without any, the app connects without SSL |

`pnpm db:studio` follows these settings too, but ignores `?host=` in `DATABASE_URL`; with `--url`, Studio takes that URL as it is instead. With `verify-full`, `DB_SSL_CA` is the path of the CA certificate of a server signed by a private one, as several hosted databases are. In Docker, mount that file into the container.

### Running

```bash
pnpm db:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

The API listens on `PORT` (3001 in `.env.example`), with Swagger UI at `/docs`. `pnpm db:seed` creates the `ADMIN` user from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. It refuses the password of `.env.example` unless `NODE_ENV` is `development` or `test`; an unset `NODE_ENV` counts as production. Other scripts:

- `pnpm build` / `pnpm start:prod`: build and run the compiled app
- `pnpm db:up`: start the Docker Postgres
- `pnpm docker:up`: build and run the API and database in Docker (the API applies pending migrations on start, see "Docker"; set real JWT secrets and `NODE_ENV=production` in `.env` for a production image)
- `pnpm db:down`: stop the Docker containers, the database and the API
- `pnpm db:studio`: open Prisma Studio; `pnpm db:migrate:deploy` applies migrations in production
- `pnpm openapi:export`: write `openapi.json`, the API contract; `pnpm openapi:check` fails when it is stale. Neither needs a database or `.env`
- `pnpm test`: run the rule tests (`src/**/*.spec.ts`)
- `pnpm test:e2e`: run the contract tests (`src/tests/e2e/*.e2e.ts`) against the Docker Postgres (`pnpm db:up` first). They use a separate `<DB_NAME>_e2e` database, created and migrated on the first run, and always connect with `DB_*`, never with `DATABASE_URL`
- `pnpm test:coverage`: run both, with 90% line and branch thresholds per file on the auth module, the permission rules, the request validation, the stored form of emails and the error handling
- `pnpm lint`: run Biome and ESLint
- `pnpm check`: check the shared files (`pnpm standards`), lint, type-check and test without changing files (runs on `git push` through Husky)
- `pnpm validate`: format, fix lint issues and type-check

### Duplicate emails

The migration `20261222120000_normalize_user_emails` saves every email without spaces around it and with `A` to `Z` in lower case. If two or more active accounts would end up with the same email, it changes nothing and fails, saying how many accounts they are. The Docker image applies migrations on start, so there such a conflict stops the API from starting.

Before you apply it to a database in use:

- It locks the `User` table while it runs, about 6 seconds for a million rows, and it sets no `lock_timeout`.
- During a rolling deploy, an instance of the old version answers 500 when it saves an email with capitals, and 401 when a migrated account signs in with its old capitals.

To fix a conflict, list the accounts:

```sql
SELECT "id", "email", "role", "createdAt"
FROM (
  SELECT *, lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C") AS "normalized"
  FROM "User"
  WHERE "deletedAt" IS NULL
) AS "active"
WHERE "normalized" IN (
  SELECT lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C")
  FROM "User"
  WHERE "deletedAt" IS NULL
  GROUP BY 1
  HAVING count(*) > 1
)
ORDER BY "normalized" COLLATE "C", "createdAt";
```

For each email, keep one account and change the email of the others, or delete them as the API does (it also sets `updatedAt`):

```sql
UPDATE "User" SET "email" = 'new-address@example.com' WHERE "id" = '<id>';

UPDATE "User"
SET "deletedAt" = now() AT TIME ZONE 'utc', "updatedAt" = now() AT TIME ZONE 'utc',
    "refreshToken" = NULL
WHERE "id" = '<id>';
```

Then tell Prisma the failed migration was rolled back, and apply it again:

```bash
pnpm exec prisma migrate resolve --rolled-back 20261222120000_normalize_user_emails
pnpm db:migrate:deploy
```

The image has no pnpm: there the CLI is `./node_modules/.bin/prisma`. A container that stopped can't be entered, so run the commands in a new one, which doesn't start the API. With Docker Compose:

```bash
docker compose run --rm api ./node_modules/.bin/prisma migrate resolve --rolled-back 20261222120000_normalize_user_emails
docker compose run --rm api ./node_modules/.bin/prisma migrate deploy
```

### Login limit variables that changed

`LOGIN_RATE_LIMIT` and `LOGIN_RATE_TTL_MS` are gone, and the app ignores them: delete them from your `.env` and your deployment. They counted every login of an address. `LOGIN_FAILURE_LIMIT_PER_IP` replaces them and counts only failed ones, in a window of 15 minutes that isn't configurable. If a proxy is in front of the app, set `TRUST_PROXY_HOPS` too (see the next section).

## Behind a proxy

The failed login limit counts by client address, so the app must know which address is the client's. Set `TRUST_PROXY_HOPS` to the number of reverse proxies between the internet and the app, each of which adds the address it saw to `X-Forwarded-For`: `0` (the default) when clients connect straight to the app, `1` behind one load balancer or nginx, `2` behind a CDN and a load balancer.

- **Too low:** every client seems to come from the proxy, so they share one address and one limit. One person's failures can block everyone's login.
- **Too high:** the app believes an entry of `X-Forwarded-For` that the client wrote, so a client can forge a new address for each request and escape the limit.

Each proxy must add the address itself, or the app trusts the header the client sent. In nginx:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

The app must also be reachable only through those proxies: a client that connects straight to it skips the hops you counted.

The limit is 10 failures per email and address, and `LOGIN_FAILURE_LIMIT_PER_IP` (default 100) per address over every email, in 15 minutes. The counts live in the memory of one instance: several instances each keep their own, and a restart forgets them. See [docs/architecture.md](docs/architecture.md), "Failed login limit".

## Docker

The image starts with `scripts/docker-start.sh`: it applies the pending migrations, then becomes the API. A migration that fails stops the start with a non-zero exit code. The image has Prisma's schema engine, so starting needs no network but the database.

### `MIGRATE_ON_START`

`true` (the default) or `false`; anything else stops the start. With several instances, or a migration that needs care (a long one, or one that locks a table), apply it as a step of its own and set `MIGRATE_ON_START=false` on the instances:

```bash
docker run --rm --env-file <file> <image> ./node_modules/.bin/prisma migrate deploy
```

### Stopping

On `SIGTERM` the API closes the server, answers the requests still running, closes the database connections and exits with code 0. That is quick, except during a database outage, when it takes over 30 seconds (see "Health checks"). Docker kills a container after 10 seconds by default, so `docker-compose.yml` sets `stop_grace_period: 40s`. Give it 40 seconds elsewhere too: `docker run --stop-timeout 40`, `terminationGracePeriodSeconds` on Kubernetes (default 30) or `stopTimeout` on Amazon ECS (default 30). Where it can't be raised, the process is killed during an outage and its running requests are lost.

Three cases don't end that way:

- A client that sent only part of a request holds the stop until the container is killed. A proxy that reads whole requests before passing them on avoids it.
- A `SIGTERM` in the first moments of the API's start, before it listens for signals, is ignored: the API starts, and is killed when the time runs out.
- With `docker run --init`, or wherever Node isn't PID 1, a clean stop exits with code 143 instead of 0.

A stop during a migration lets it finish, and then doesn't start the API. If the time runs out first, the container is killed, but **Postgres may still finish and commit the migration while Prisma has it as failed**, and the next start refuses to go on (`P3009`). Check what it changed in the database, then run `./node_modules/.bin/prisma migrate resolve` with `--applied <migration>` or `--rolled-back <migration>`.

### Container health check

The image's `HEALTHCHECK` calls `GET /health`, so a database outage doesn't get the API restarted. It allows about two and a half minutes to start: an orchestrator that replaces unhealthy containers, such as Docker Swarm, would kill a longer migration. Kubernetes ignores it: point the liveness probe at `/health` and the readiness probe at `/health/ready`.

## Health checks

- `GET /health` answers 200 while the process runs, and never asks the database. Use it for liveness: restarting the app doesn't fix a database that is down.
- `GET /health/ready` runs a cheap query, and answers 503 when the database is down or takes over 2 seconds. Use it for readiness, to stop sending traffic to an instance. The answer never says why; the log does, as a code in `error.cause.message` and never with the host, user or database:

| Code                | Meaning                                              |
| ------------------- | ---------------------------------------------------- |
| `ECONNREFUSED`      | Nothing listens on that host and port                |
| `ENOTFOUND`         | The host name doesn't exist                          |
| `TIMEOUT`           | No answer in time, or no free connection in the pool |
| `28P01`             | Wrong user or password                               |
| `3D000`             | The database doesn't exist                           |
| `SSL_NOT_SUPPORTED` | `DB_SSL_MODE` asks for SSL and the server has none   |
| `CONNECTION_CLOSED` | The database closed the connection                   |
| `UNKNOWN`           | Any failure that comes without a code                |

Other codes come as they are from Node, or from Postgres ([SQLSTATE](https://www.postgresql.org/docs/17/errcodes-appendix.html)).

After an outage the app recovers by itself, within about half a minute. For that, a query that sends nothing for 30 seconds is cut: see [docs/architecture.md](docs/architecture.md), "Database timeouts".

## Project Structure

```text
src/
  main.ts          Bootstrap; app.setup.ts holds the security headers, CORS, validation pipe, serializer, error filter, Swagger
  modules/         Domain modules: auth, users (controller, service, Zod schemas, repository contract)
  infra/prisma/    PrismaService, schema, migrations, seed, repository implementations
  common/          Decorators (@Public, @CurrentUser, @Roles), validation, errors, shared schemas
  config/          Zod-validated environment variables
  tests/           Contract tests (e2e/), fixtures and the test setup
docs/              Architecture, coding conventions, the shared standard and the test standard
standards/         Configs and docs shared with boilerplate-next and boilerplate-vite, and their check
.agents/skills/    AI-agent skills (linked from .claude/skills/)
```

See [docs/architecture.md](docs/architecture.md) for layers, auth and the repository pattern, [docs/conventions.md](docs/conventions.md) for naming and the module scaffold, and [docs/testing.md](docs/testing.md) and [docs/testing-stack.md](docs/testing-stack.md) for how to write tests.

## Maintaining this template

This template is one of three boilerplates (`boilerplate-nest`, `boilerplate-next` and `boilerplate-vite`) that share one standard. The shared files live in `standards/` and are listed, with their hashes, in `standards/manifest.json`. `pnpm standards` checks that none of them drifted, and `pnpm check` runs it first. A change to a shared file goes to the three boilerplates together, with a migration in `standards/migrations/` (see [standards/README.md](standards/README.md) and [docs/standards.md](docs/standards.md)).

## License

MIT. See [LICENSE](LICENSE).
