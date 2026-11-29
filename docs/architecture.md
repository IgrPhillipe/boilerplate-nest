# Architecture

Overview of the architectural decisions for this boilerplate.

---

## Layers

```
┌─────────────────────────────────┐
│          src/main.ts            │  Bootstrap, Swagger, global pipes/filters
├─────────────────────────────────┤
│        src/modules/             │  Domain modules: controller → service → repository interface
├─────────────────────────────────┤
│        src/common/              │  Cross-cutting: decorators, filters, interceptors, middlewares
├─────────────────────────────────┤
│        src/infra/               │  Infrastructure: Prisma client, repository implementations
├─────────────────────────────────┤
│        src/config/              │  Validated env vars (ApiConfig + Zod)
└─────────────────────────────────┘
```

**Dependency flow:** modules → infra → config  
Upper layers import lower layers. Never the reverse.

Imports use path aliases — see `docs/conventions.md`.

---

## Entry Point

`src/main.ts` bootstraps the NestJS application:

- Calls `ApiConfig.bootstrap(process.env)` to validate env vars at startup
- Registers global pipes (`ValidationPipe` with `whitelist: true`)
- Sets up Swagger UI at `/api/docs`
- Starts the HTTP server on `ApiConfig.PORT`

---

## Modules

Domain-driven organization. Each module is self-contained.

```
modules/
└── <module>/
    ├── <module>.controller.ts
    ├── <module>.service.ts
    ├── <module>.module.ts
    ├── dto/
    │   ├── index.ts
    │   └── <action>-<entity>.dto.ts
    ├── guards/             # module-specific guards (optional)
    ├── strategies/         # Passport strategies (optional)
    └── repositories/
        ├── index.ts
        ├── <entity>.repository.interface.ts   # abstract contract
        ├── <entity>.repository.token.ts       # DI injection token
        └── types/
            ├── index.ts
            ├── <entity>.record.ts             # raw DB shape
            └── <entity>.types.ts              # domain types
```

Rules:

- Controllers only handle HTTP (parse input, call service, return DTO)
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
    ├── prisma.service.ts        # PrismaClient wrapper (OnModuleInit/Destroy)
    ├── schema.prisma            # Prisma schema
    ├── migrations/              # Prisma migration files
    └── repositories/
        ├── index.ts
        └── <entity>.prisma.repository.ts   # implements module interface
```

`PrismaModule` is global — import it once in `AppModule`, inject `PrismaService` anywhere.

---

## Common

Cross-cutting concerns in `src/common/`:

```
common/
├── decorators/
│   ├── current-user.decorator.ts   # @CurrentUser() — extracts user from JWT payload
│   └── public.decorator.ts         # @Public() — skips JWT guard
├── filters/                        # exception filters
├── interceptors/                   # response interceptors
├── middlewares/                    # NestJS middlewares
└── index.ts
```

Import via `@common/*`.

---

## Auth

JWT-based auth with access + refresh token flow in `src/modules/auth/`:

- **Local strategy** — validates email/password on login
- **JWT access strategy** — protects all routes by default (global `JwtAuthGuard`)
- **JWT refresh strategy** — used only on the refresh endpoint
- `@Public()` decorator opts a route out of JWT protection
- `@CurrentUser()` extracts the authenticated user from the JWT payload

---

## Config

Environment variables validated in `src/config/config.ts` with Zod.  
Exposed as static properties on `ApiConfig` via `ApiConfig.bootstrap(process.env)`.

```typescript
import { ApiConfig } from "@config";

ApiConfig.PORT; // number
ApiConfig.DATABASE_URL; // string
ApiConfig.JWT_ACCESS_SECRET; // string
```

Never read `process.env` directly outside of `config.ts`.

---

## Tests

```
src/
  modules/
    <module>/            # unit tests alongside source (optional)
test/
  app.e2e-spec.ts        # e2e tests (Vitest + Supertest)
```

| Type     | Runner | Command              |
| -------- | ------ | -------------------- |
| Unit     | Vitest | `pnpm test`          |
| e2e      | Vitest | `pnpm test:e2e`      |
| Coverage | Vitest | `pnpm test:coverage` |
