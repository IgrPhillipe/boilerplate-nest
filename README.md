# Boilerplate Nest

Starter template for NestJS REST APIs. It comes with JWT authentication, a users module built on the repository pattern, Swagger docs, a Dockerized PostgreSQL database, linting and AI-agent configuration already wired up, so a new API starts from working conventions instead of an empty folder.

## Features

- Email and password login with Passport, Argon2 hashing and JWT access and refresh tokens (`POST /auth/login`, `/auth/refresh`, `/auth/logout`), with refresh tokens rotated and stored hashed
- Users CRUD with pagination and search, using a repository interface and injection token in the module and a Prisma implementation in `src/infra/`
- Swagger UI at `/docs` with bearer auth, and a `GET /health` endpoint
- Environment variables validated with Zod at startup (`ApiConfig` in `src/config/config.ts`)
- Global validation pipe with class-validator DTOs, structured logging with pino and a development/production CORS split
- Prisma migrations, a seed script that creates an admin user, a multi-stage Dockerfile and a Docker Compose setup for the API and database

## Tech Stack

- **Backend:** NestJS 11, TypeScript, Passport (local and JWT), class-validator, Zod, pino
- **Database:** PostgreSQL 17, Prisma 7 with the `pg` driver adapter
- **Testing:** Vitest, Supertest
- **Tooling:** Biome, ESLint, Husky, EditorConfig, Docker, pnpm
- **AI tooling:** agent skills in `.agents/skills/` (linked into `.claude/skills/` for Claude Code), pinned in `skills-lock.json`. Some skills include Python helper scripts, which is why GitHub lists Python as a language.

## Getting Started

### Prerequisites

- Node.js 22 (the Docker image uses `node:22-alpine`)
- pnpm 11 (pinned in `packageManager`; Corepack picks it up)
- Docker, for the local PostgreSQL database

### Installation

Create a new repository from this template with **Use this template** on GitHub, or with the GitHub CLI:

```bash
gh repo create <your-api> --template IgrPhillipe/boilerplate-nest --private --clone
cd <your-api>
pnpm install
cp .env.example .env
```

Then rename the package in `package.json`, set new JWT secrets and Swagger metadata in `.env`, and add your own modules next to `auth` and `users`. To work on the template itself:

```bash
git clone git@github.com:IgrPhillipe/boilerplate-nest.git
cd boilerplate-nest
pnpm install
cp .env.example .env
```

`.env` holds the port, the database connection (`DB_*`), the JWT secrets and lifetimes, the seed admin credentials (`ADMIN_*`) and the Swagger metadata (`API_*`).

### Running

```bash
pnpm db:up
pnpm db:generate
pnpm db:migrate
pnpm dev
```

The API listens on `PORT` (3001 in `.env.example`), with Swagger UI at `/docs`. Other scripts:

- `pnpm build` / `pnpm start:prod`: build and run the compiled app
- `pnpm db:seed`: create the admin user from `ADMIN_EMAIL` and `ADMIN_PASSWORD`
- `pnpm docker:up` / `pnpm docker:down`: build and run the API and database in Docker
- `pnpm db:studio`: open Prisma Studio; `pnpm db:migrate:deploy` applies migrations in production
- `pnpm test` / `pnpm test:e2e`: run Vitest unit (`src/**/*.spec.ts`) and e2e (`test/**/*.e2e-spec.ts`) specs; the template ships a `UsersService` unit spec
- `pnpm lint`: run Biome and ESLint
- `pnpm check`: lint, type-check and test without changing files (runs on `git push` through Husky)
- `pnpm validate`: format, fix lint issues and type-check

## Project Structure

```text
src/
  main.ts          Bootstrap: CORS, validation pipe, Swagger
  modules/         Domain modules: auth, users (controller, service, DTOs, repository contract)
  infra/prisma/    PrismaService, schema, migrations, seed, repository implementations
  common/          Decorators and shared utilities
  config/          Zod-validated environment variables (ApiConfig)
docs/              Architecture and coding conventions
.agents/skills/    AI-agent skills (linked from .claude/skills/)
```

See [docs/architecture.md](docs/architecture.md) for layers, auth and the repository pattern, and [docs/conventions.md](docs/conventions.md) for naming and the module scaffold.
