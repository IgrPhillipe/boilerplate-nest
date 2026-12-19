# Conventions

Patterns to ensure consistency across contributors.

Stack: NestJS 12 + Prisma 7 + PostgreSQL + Passport JWT + Swagger + Zod + Vitest + Biome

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
│       ├── prisma-exception.filter.ts  # Prisma errors → 404/409
│       ├── schema.prisma
│       ├── seed.ts
│       ├── migrations/
│       └── repositories/       # Prisma implementations of module repository interfaces
├── common/
│   ├── decorators/             # @CurrentUser, @Public, @Roles
│   ├── filters/                # exception filters
│   ├── interceptors/           # response interceptors
│   ├── middlewares/            # NestJS middlewares
│   └── utils/                  # shared pure utilities
├── config/
│   └── config.ts               # Zod schema, validateEnv, Env type
├── app.setup.ts                # CORS, pipes, Swagger (shared with e2e)
└── main.ts
└── tests/
    ├── setup.ts                # fixed clock for every test
    ├── e2e/                    # contract tests <module>.e2e.ts and the test app helpers
    └── fixtures/               # data builders, the fixed clock, a valid env
```

Project docs live in `docs/` at the repository root.

---

## Naming

| Context                 | Pattern                                           | Example                                              |
| ----------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| DB table                | plural + `snake_case`                             | `users`                                              |
| DB column               | `snake_case`                                      | `created_at`                                         |
| Prisma model            | PascalCase singular                               | `User`                                               |
| Entity type / class     | PascalCase singular                               | `User`, `UsersService`                               |
| Variables / properties  | camelCase                                         | `accessToken`, `userId`                              |
| DTOs                    | PascalCase + `Dto` suffix                         | `CreateUserDto`, `UserIdParamDto`                    |
| Repository interface    | PascalCase + `Repository` (no `Interface` suffix) | `UsersRepository`                                    |
| Files                   | kebab-case + `.` + type                           | `create-user.dto.ts`, `users.service.ts`             |
| Constants               | UPPER_SNAKE_CASE                                  | `USERS_REPOSITORY`                                   |
| Injection tokens        | UPPER_SNAKE_CASE constant (`Symbol`)              | `USERS_REPOSITORY`                                   |
| Prisma repository files | kebab-case + `.prisma.repository.ts`              | `users.prisma.repository.ts`                         |
| HTTP collection route   | plural                                            | `/users`                                             |
| Module folder           | singular preferred                                | `modules/user/` (legacy exception: `modules/users/`) |

---

## Types / DTOs / Records

Three shapes — never mix responsibilities:

| Layer                | Artifact                         | Form                                       | Role                                                   |
| -------------------- | -------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| HTTP                 | `dto/*`                          | `class` + class-validator + `@ApiProperty` | Request/response wire format                           |
| App / port contracts | `repositories/types/*.types.ts`  | `type`                                     | Domain view + `*Data` / `*Params` for the repository   |
| Persistence shape    | `repositories/types/*.record.ts` | `type`                                     | Raw DB row in camelCase (no Prisma imports in modules) |

Rules:

- `*Record` — full persisted shape (includes secrets and `deletedAt` when present)
- Domain type (e.g. `User`) — `Omit` of fields that must not leave the app/API
- `*Data` / `*Params` — write/read contracts for the repository port
- DTO — HTTP boundary only; mapping happens in mappers (not inline in the service)
- No entity classes; Prisma models stay in `schema.prisma`
- Modules never import the generated Prisma client (`src/infra/prisma/generated/`, gitignored; `pnpm db:generate` creates it); services never import Prisma

---

## Mappers

Pure object (no Nest DI) that translates between DTO, `*Data`, and domain:

```
modules/<module>/
└── mappers/
    ├── index.ts
    └── <entity>.mapper.ts
```

```typescript
export const UserMapper = {
	toDomain(record: UserRecord): User {
		/* ... */
	},
	toCreateData(dto: CreateUserDto, passwordHash: string): CreateUserData {
		/* ... */
	},
	toUpdateData(dto: UpdateUserDto): UpdateUserData["data"] {
		/* ... */
	},
};
```

Rules:

- File: `<entity>.mapper.ts`; export const `<Entity>Mapper`
- Methods: `toDomain` (Record → domain), `toCreateData` / `toUpdateData` (DTO → repo contracts)
- No `@Injectable()` — plain functions on an object; services import and call
- Business side effects stay in the service (e.g. password hash before `toCreateData`)
- Add `toResponse` only when the HTTP response shape diverges from the domain type
- Services must not assemble Record/domain objects field-by-field

---

## Repository contract

Repository interfaces live in the module; Prisma adapters live in `infra/`. Stable verbs:

```typescript
export interface UsersRepository {
	create(data: CreateUserData): Promise<UserRecord>;
	list(params: ListUsersParams): Promise<{ data: User[]; total: number }>;
	detail(id: string): Promise<UserRecord | null>;
	update(data: UpdateUserData): Promise<UserRecord>;
	byEmail(params: FindByEmailParams): Promise<UserRecord | null>;
	delete(id: string): Promise<void>;
}
```

Rules:

- Verbs: `create` | `list` | `detail` | `update` | `byX` (natural unique lookup) | `delete`
- Mutations / `detail` / `byX` return `*Record`
- `list` returns the public domain type (no secrets / no `deletedAt`)
- Soft-delete: adapters filter `deletedAt: null` on `list`, `detail`, and `byX`
- Adapters contain no business logic
- Inject via token (`USERS_REPOSITORY`); do not inject the Prisma class into services
- No service interfaces; no generic `IUseCase` — extract a use-case class only when a method grows fat

---

## Module Scaffold

Every module **must** follow this structure:

```
modules/<module>/
├── <module>.controller.ts       # @Controller("<plural>") e.g. users
├── <module>.service.ts
├── <module>.module.ts
├── dto/
│   ├── index.ts                         # re-exports all DTOs
│   └── <action>-<entity>.dto.ts        # e.g. create-user.dto.ts
├── mappers/
│   ├── index.ts
│   └── <entity>.mapper.ts              # DTO ↔ *Data ↔ domain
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

| Alias        | Resolves to     |
| ------------ | --------------- |
| `@config`    | `src/config`    |
| `@common/*`  | `src/common/*`  |
| `@infra/*`   | `src/infra/*`   |
| `@modules/*` | `src/modules/*` |
| `@tests/*`   | `src/tests/*`   |

---

## Rules

- Never use relative paths between modules — always use `@` aliases
- Controllers must not contain business logic — delegate to services
- Services must not import Prisma directly — interact via repository interface
- Repositories (infra) must not contain business logic
- DTOs must use `class-validator` decorators + be validated by `ValidationPipe`
- Types inferred from Zod schemas where applicable: `z.infer<typeof schema>`
- Injection tokens are `Symbol` constants defined in `<entity>.repository.token.ts`
- `@Public()` must be explicit — all routes are JWT-protected by default
- Read config through `ConfigService<Env, true>` (inject it, or use `registerAsync`/`forRootAsync` factories), never at module load
- Never read `process.env` directly outside of `config.ts`
- Use `@CurrentUser()` in controllers instead of `@Request()`

---

## DTOs / Validation

DTOs use `class-validator` + `class-transformer` for HTTP validation and `@nestjs/swagger` for documentation.

```typescript
import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MinLength } from "class-validator";

export class CreateUserDto {
	@ApiProperty({ example: "user@example.com" })
	@IsEmail()
	email: string;

	@ApiProperty({ minLength: 8 })
	@IsString()
	@MinLength(8)
	password: string;
}
```

Rules:

- Always export DTOs via the folder's `index.ts` barrel
- Response DTOs (e.g. `UserDto`) never expose sensitive fields like `password` / `refreshToken`
- Use `@ApiProperty` on every property — Swagger docs are first-class
- Use `@ApiTags`, `@ApiOperation`, `@ApiOkResponse`, `@ApiBadRequestResponse` on every controller method

---

## Tests

The test standard is [docs/testing.md](testing.md); how this repository meets it (runners, the test app, templates, the route table) is in [docs/testing-stack.md](testing-stack.md). In short:

```
src/
  modules/<module>/<name>.spec.ts   # rule tests, next to the source, only for the sensitive list
  tests/
    e2e/<module>.e2e.ts             # contract tests with Supertest against the test database
    e2e/app.ts                      # createTestApp, reset, login, signIn
    fixtures/                       # data builders, NOW, a valid env
```

| Rule           | Detail                                                                |
| -------------- | --------------------------------------------------------------------- |
| Rule test file | `<name>.spec.ts` next to the source                                   |
| Contract file  | `src/tests/e2e/<module>.e2e.ts`, one per module                       |
| Title          | `test("<result> when <condition>")`, lowercase, English, never `it`   |
| Every route    | An allowed and a denied case (no session, wrong role, someone else's) |
| Runner         | Vitest projects `unit` and `e2e` in `vitest.config.mts`               |
| Commands       | `pnpm test`, `pnpm test:e2e`, `pnpm test:coverage`                    |

---

## Environment Variables

Validated in `src/config/config.ts` with Zod. `ConfigModule.forRoot({ validate: validateEnv })` loads `.env`, validates it once at startup, and `ConfigService` serves the parsed values. Never read `process.env` or the config at module load: inject the service, or use an async factory.

```typescript
import type { Env } from "@config";
import { ConfigService } from "@nestjs/config";

constructor(private readonly config: ConfigService<Env, true>) {}

this.config.get("PORT", { infer: true }); // number
this.config.get("DATABASE_URL", { infer: true }); // built from DB_*
```

| Key                      | Env var                  | Usage                                                   |
| ------------------------ | ------------------------ | ------------------------------------------------------- |
| `PORT`                   | `PORT`                   | HTTP server port                                        |
| `DATABASE_URL`           | `DB_*`                   | Prisma connection string                                |
| `JWT_ACCESS_SECRET`      | `JWT_ACCESS_SECRET`      | Access token secret (32+ chars, no placeholder in prod) |
| `JWT_REFRESH_SECRET`     | `JWT_REFRESH_SECRET`     | Refresh token secret (32+ chars, differs from access)   |
| `JWT_ACCESS_EXPIRES_IN`  | `JWT_ACCESS_EXPIRES_IN`  | Access token TTL                                        |
| `JWT_REFRESH_EXPIRES_IN` | `JWT_REFRESH_EXPIRES_IN` | Refresh token TTL                                       |
| `CORS_ORIGINS`           | `CORS_ORIGINS`           | Allowed origins, comma-separated                        |
| `LOGIN_RATE_LIMIT`       | `LOGIN_RATE_LIMIT`       | Login attempts per IP per `LOGIN_RATE_TTL_MS`           |

---

## Framework-specific (NestJS)

- **Modules:** every domain is a NestJS module registered in `AppModule`
- **Global guards:** `JwtAuthGuard` then `RolesGuard` are applied globally; use `@Public()` to opt out and `@Roles(Role.ADMIN)` to restrict
- **Global pipes:** `ValidationPipe({ whitelist: true })` strips unknown properties
- **Swagger:** configured in `app.setup.ts` at `/docs`, off in production; annotate all controllers and DTOs
- **Prisma:** `PrismaModule` is global — never import it more than once
- **CORS:** configured in `app.setup.ts` from `CORS_ORIGINS`; when it is empty, dev allows localhost:3000 (Next.js) and :5173 (Vite) and production allows none
- **Biome + ESLint:** Biome for formatting/fast checks; ESLint for NestJS/TypeScript-specific rules
