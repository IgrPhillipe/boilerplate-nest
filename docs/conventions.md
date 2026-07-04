# Conventions

Patterns to ensure consistency across contributors.

Stack: NestJS 11 + Prisma 7 + PostgreSQL + Passport JWT + Swagger + Zod + Vitest + Biome

---

## Folder Structure

```
src/
├── modules/
│   └── <module>/               # domain module — mandatory scaffold (see Module Scaffold below)
├── infra/
│   └── prisma/
│       ├── prisma.module.ts
│       ├── prisma.service.ts
│       ├── schema.prisma
│       ├── migrations/
│       └── repositories/       # Prisma implementations of module repository interfaces
├── common/
│   ├── decorators/             # @CurrentUser, @Public, etc.
│   ├── filters/                # exception filters
│   ├── interceptors/           # response interceptors
│   └── middlewares/            # NestJS middlewares
├── config/
│   └── config.ts               # ApiConfig + Zod schema
└── main.ts
test/                           # e2e tests (root level)
```

Project docs live in `docs/` at the repository root.

---

## Naming

| Context | Pattern | Example |
|---------|---------|---------|
| Classes (controllers, services, modules) | PascalCase + suffix | `UsersController`, `AuthService`, `UsersModule` |
| DTOs | PascalCase + `Dto` suffix | `CreateUserDto`, `UserIdParamDto` |
| Interfaces | PascalCase + `Interface` suffix | `UsersRepositoryInterface` |
| Files | kebab-case + `.` + type | `create-user.dto.ts`, `users.service.ts` |
| Variables / properties | camelCase | `accessToken`, `userId` |
| Constants | UPPER_SNAKE_CASE | `USERS_REPOSITORY_TOKEN` |
| Injection tokens | UPPER_SNAKE_CASE constant | `USERS_REPOSITORY` |
| Prisma repository files | kebab-case + `.prisma.repository.ts` | `users.prisma.repository.ts` |

---

## Module Scaffold

Every module **must** follow this structure:

```
modules/<module>/
├── <module>.controller.ts
├── <module>.service.ts
├── <module>.module.ts
├── dto/
│   ├── index.ts                         # re-exports all DTOs
│   └── <action>-<entity>.dto.ts        # e.g. create-user.dto.ts
├── guards/                              # optional — module-specific guards
│   └── <name>.guard.ts
├── strategies/                          # optional — Passport strategies
│   └── <name>.strategy.ts
└── repositories/
    ├── index.ts
    ├── <entity>.repository.interface.ts
    ├── <entity>.repository.token.ts
    └── types/
        ├── index.ts
        ├── <entity>.record.ts
        └── <entity>.types.ts
```

The Prisma implementation lives in `src/infra/prisma/repositories/` and is provided to the module via its DI token.

---

## Path Aliases

Always use aliases — never relative paths between distinct modules.

| Alias | Resolves to |
|-------|-------------|
| `@config` | `src/config` |
| `@common/*` | `src/common/*` |
| `@infra/*` | `src/infra/*` |
| `@modules/*` | `src/modules/*` |

---

## Rules

- Never use relative paths between modules — always use `@` aliases
- Controllers must not contain business logic — delegate to services
- Services must not import Prisma directly — interact via repository interface
- Repositories (infra) must not contain business logic
- DTOs must use `class-validator` decorators + be validated by `ValidationPipe`
- Types inferred from Zod schemas where applicable: `z.infer<typeof schema>`
- Injection tokens are string constants defined in `<entity>.repository.token.ts`
- `@Public()` must be explicit — all routes are JWT-protected by default
- `ApiConfig` properties are read-only after `bootstrap` — never reassign
- Never read `process.env` directly outside of `config.ts`

---

## DTOs / Validation

DTOs use `class-validator` + `class-transformer` for HTTP validation and `@nestjs/swagger` for documentation.

```typescript
import { ApiProperty } from "@nestjs/swagger"
import { IsEmail, IsString, MinLength } from "class-validator"

export class CreateUserDto {
  @ApiProperty({ example: "user@example.com" })
  @IsEmail()
  email: string

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  password: string
}
```

Rules:
- Always export DTOs via the folder's `index.ts` barrel
- Response DTOs (e.g. `UserDto`) never expose sensitive fields like `passwordHash`
- Use `@ApiProperty` on every property — Swagger docs are first-class
- Use `@ApiTags`, `@ApiOperation`, `@ApiOkResponse`, `@ApiBadRequestResponse` on every controller method

---

## Tests

```
src/
  modules/
    <module>/   # unit tests alongside source — <name>.spec.ts
test/
  app.e2e-spec.ts   # e2e with Supertest
```

| Rule | Detail |
|------|--------|
| Unit file naming | `<name>.spec.ts` |
| e2e file naming | `<name>.e2e-spec.ts` |
| Runner | Vitest (`pnpm test` / `pnpm test:e2e`) |
| e2e config | `vitest.config.e2e.ts` |

---

## Environment Variables

Validated in `src/config/config.ts` with Zod. Import via `ApiConfig` — never `process.env` directly.

```typescript
import { ApiConfig } from "@config"

ApiConfig.PORT
ApiConfig.DATABASE_URL
ApiConfig.JWT_ACCESS_SECRET
```

| Property | Env var | Usage |
|----------|---------|-------|
| `PORT` | `PORT` | HTTP server port |
| `DATABASE_URL` | `DATABASE_URL` | Prisma connection string |
| `JWT_ACCESS_SECRET` | `JWT_ACCESS_SECRET` | Access token secret |
| `JWT_REFRESH_SECRET` | `JWT_REFRESH_SECRET` | Refresh token secret |
| `JWT_ACCESS_EXPIRES_IN` | `JWT_ACCESS_EXPIRES_IN` | Access token TTL |
| `JWT_REFRESH_EXPIRES_IN` | `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL |

---

## Framework-specific (NestJS)

- **Modules:** every domain is a NestJS module registered in `AppModule`
- **Global guards:** `JwtAuthGuard` is applied globally; use `@Public()` to opt out
- **Global pipes:** `ValidationPipe({ whitelist: true })` strips unknown properties
- **Swagger:** configured in `main.ts`; annotate all controllers and DTOs
- **Prisma:** `PrismaModule` is global — never import it more than once
- **Biome + ESLint:** Biome for formatting/fast checks; ESLint for NestJS/TypeScript-specific rules
