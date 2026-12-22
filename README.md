# Boilerplate Nest

NestJS REST API template with authentication, user management, Swagger and PostgreSQL.

## Features

- JWT login with rotating refresh tokens
- `USER` and `ADMIN` roles
- Password and email change routes
- Users CRUD with pagination and search
- Swagger UI and committed `openapi.json`
- Zod validation for requests, responses and environment
- Docker image and Compose setup

## Stack

- **Backend:** NestJS 12, TypeScript 6, Passport, Zod, pino
- **Database:** PostgreSQL 17, Prisma 7
- **Testing:** Vitest, Supertest
- **Tooling:** Biome, ESLint, GitHub Actions
- **Infra:** Docker

## Setup

Requires Node.js 26, pnpm 12, Docker and GitHub CLI.

```bash
gh repo create my-api --template IgrPhillipe/boilerplate-nest --private --clone
cd my-api
pnpm install
cp .env.example .env
pnpm db:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

API: `http://localhost:3001`. Swagger, outside production: `/docs`. Variables: [.env.example](.env.example).

## Scripts

| Command               | Description                             |
| --------------------- | --------------------------------------- |
| `pnpm test`           | Unit tests                              |
| `pnpm test:e2e`       | End-to-end tests, requires `pnpm db:up` |
| `pnpm check`          | Lint, types and tests, read-only        |
| `pnpm validate`       | Format, lint fixes and types            |
| `pnpm docker:up`      | API and database in Docker              |
| `pnpm openapi:export` | Regenerate `openapi.json`               |
| `pnpm db:drift`       | Schema against migrations (CI does it)  |

## Docs

[Architecture](docs/architecture.md) · [Conventions](docs/conventions.md) · [Testing](docs/testing.md) · [Deploy](docs/deploy.md) · [Shared standard](standards/README.md) · [Duplicate emails](docs/duplicate-emails.md)

## License

[MIT](LICENSE)
