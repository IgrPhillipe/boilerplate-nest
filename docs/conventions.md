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
│       ├── schema.prisma
│       ├── seed.ts
│       ├── migrations/
│       ├── generated/          # Prisma client (pnpm db:generate, gitignored)
│       └── repositories/       # Prisma implementations of module repository interfaces
├── common/
│   ├── decorators/             # @CurrentUser, @Public, @Roles
│   ├── errors/                 # error codes, DomainException, field issues from Zod, the error schema
│   ├── filters/                # AllExceptionsFilter, the body of every error
│   ├── interceptors/           # response interceptors (empty for now)
│   ├── middlewares/            # NestJS middlewares (empty for now)
│   ├── pipes/                  # SchemaValidationPipe and its 400, findUnvalidatedParams, findUnserializedHandlers
│   ├── schemas/                # shared Zod schemas (dateTimeSchema, textSchema)
│   └── utils/                  # shared pure utilities (normalizeEmail)
├── config/
│   ├── config.ts               # Zod schema, validateEnv, validateSeedEnv, Env type
│   └── index.ts
├── app.module.ts               # root module: config, logger, Prisma, users, auth
├── app.controller.ts           # GET /health, GET /health/ready
├── app.service.ts              # the health checks
├── app.logger.ts               # pino options: log levels, credential headers redacted
├── health.schema.ts            # the health response schema
├── app.setup.ts                # trusted proxies, helmet, CORS, validation pipe, serializer, error filter, Swagger (shared with e2e)
├── openapi.ts                  # the OpenAPI document, for /docs and openapi.json
├── export-openapi.ts           # pnpm openapi:export and openapi:check
├── main.ts
└── tests/
    ├── setup.ts                # fixed clock for every test
    ├── e2e/                    # contract tests <module>.e2e.ts and the test app helpers
    └── fixtures/               # data builders, the fixed clock, a valid env
```

Project docs live in `docs/` at the repository root.

---

## Naming

| Context                 | Pattern                                                           | Example                                              |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| DB table                | the Prisma model name, no `@@map`                                 | `"User"`                                             |
| DB column               | the Prisma field name, no `@map`                                  | `"createdAt"`                                        |
| Prisma model            | PascalCase singular                                               | `User`                                               |
| Prisma field            | camelCase                                                         | `createdAt`, `deletedAt`                             |
| Entity type             | PascalCase singular                                               | `User`, `UserRecord`                                 |
| Class                   | PascalCase                                                        | `UsersService`, `UsersPrismaRepository`              |
| Variables / properties  | camelCase                                                         | `accessToken`, `userId`                              |
| Zod schemas             | camelCase + `Schema` suffix                                       | `createUserSchema`, `userIdParamSchema`              |
| Schema types (DTOs)     | PascalCase + `Dto` suffix, inferred from a schema                 | `CreateUserDto`, `UserIdParamDto`                    |
| Repository interface    | PascalCase + `Repository` (no `Interface` suffix)                 | `UsersRepository`                                    |
| Files                   | kebab-case + `.` + type                                           | `create-user.schema.ts`, `users.service.ts`          |
| Repository files        | module name + `.repository.interface.ts` / `.repository.token.ts` | `users.repository.interface.ts`                      |
| Constants               | UPPER_SNAKE_CASE                                                  | `USERS_REPOSITORY`                                   |
| Injection tokens        | UPPER_SNAKE_CASE constant (`Symbol`)                              | `USERS_REPOSITORY`                                   |
| Prisma repository files | kebab-case + `.prisma.repository.ts`                              | `users.prisma.repository.ts`                         |
| HTTP collection route   | plural                                                            | `/users`                                             |
| Module folder           | singular preferred                                                | `modules/user/` (legacy exception: `modules/users/`) |

### Files and folders

The names in every stack are in `docs/standards.md`, "Naming"; here, as the Nest CLI writes them, every file name is kebab-case. Biome's `useFilenamingConvention` checks the case with the shared default of `standards/biome.base.json` (kebab-case), so nest's `biome.json` adds no override. It doesn't check folders or whether a name matches its export: review does.

| Folder                                                       | Convention                                                                                                                                                            | Example                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/modules/<module>/`, `src/common/`, `src/infra/`, `src/` | kebab-case, `.` and the type: `module`, `controller`, `service`, `guard`, `strategy`, `decorator`, `pipe`, `filter`, `factory`, `schema`, `mapper`, `logger`, `setup` | `users.service.ts`, `jwt-auth.guard.ts`, `create-user.schema.ts` |
| a helper without a Nest type                                 | kebab-case, named after its export                                                                                                                                    | `find-unvalidated-params.ts`, `authenticated-user.ts`            |
| `src/modules/<module>/repositories/`                         | `<module>.repository.interface.ts`, `<module>.repository.token.ts`, `types/<entity>.types.ts`, `types/<entity>.record.ts`                                             | `users.repository.token.ts`, `user.record.ts`                    |
| `src/infra/prisma/repositories/`                             | `<module>.prisma.repository.ts`                                                                                                                                       | `users.prisma.repository.ts`                                     |
| tests                                                        | `<file>.spec.ts` next to the source; `src/tests/e2e/<module>.e2e.ts`; `src/tests/fixtures/<topic>.ts`                                                                 | `users.service.spec.ts`, `users.e2e.ts`, `fixtures/users.ts`     |
| root, `standards/`                                           | kebab-case                                                                                                                                                            | `vitest.config.mts`, `prisma.config.ts`, `check-standards.mjs`   |
| `src/infra/prisma/generated/`                                | the Prisma client, as `pnpm db:generate` writes it                                                                                                                    | gitignored, so Biome skips it                                    |
| folders                                                      | kebab-case                                                                                                                                                            | `modules/users/`, `common/decorators/`, `repositories/types/`    |

---

## Types / DTOs / Records

Three shapes — never mix responsibilities:

| Layer                | Artifact                         | Form                               | Role                                                   |
| -------------------- | -------------------------------- | ---------------------------------- | ------------------------------------------------------ |
| HTTP                 | `schemas/*`                      | Zod schema + type inferred from it | Request/response wire format                           |
| App / port contracts | `repositories/types/*.types.ts`  | `type`                             | Domain view + `*Data` / `*Params` for the repository   |
| Persistence shape    | `repositories/types/*.record.ts` | `type`                             | Raw DB row in camelCase (no Prisma imports in modules) |

Rules:

- `*Record` — full persisted shape (includes secrets and `deletedAt` when present)
- Domain type (e.g. `User`) — `Omit` of fields that must not leave the app/API
- `*Data` / `*Params` — write/read contracts for the repository port
- Schema types (`*Dto`) — HTTP boundary only; mapping happens in mappers (not inline in the service)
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
	toCreateData({
		dto,
		passwordHash,
	}: {
		dto: CreateUserDto;
		passwordHash: string;
	}): CreateUserData {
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
	byEmail(params: FindByEmailParams): Promise<UserRecord | null>;
	update(data: UpdateUserData): Promise<UserRecord>;
	updateIfPassword(data: UpdateIfPasswordData): Promise<UserRecord | null>;
	updateRefreshToken(data: UpdateRefreshTokenData): Promise<UserRecord>;
	delete(id: string): Promise<void>;
}
```

Rules:

- Verbs: `create` | `list` | `detail` | `byX` (natural unique lookup) | `update` | `updateX` (one field the service sets on its own, such as the refresh token) | `updateIfX` (only while the stored `X` is still the one given, in one statement; `null` when it isn't) | `delete`
- `create`, `update`, `updateX`, `detail` and `byX` return `*Record`; `delete` returns nothing
- `list` returns the public domain type (no secrets / no `deletedAt`)
- Soft-delete: adapters filter `deletedAt: null` on `list`, `detail`, and `byX`
- Adapters contain no business logic
- Inject via token (`USERS_REPOSITORY`); do not inject the Prisma class into services
- No service interfaces; no generic `IUseCase` — extract a use-case class only when a method grows fat

---

## Module Scaffold

A module that owns data **must** follow this structure. A module without its own table (`auth`) keeps only the folders it uses: `auth` has `schemas/`, `guards/`, `strategies/` and `types/`, and reads users through `UsersService`.

```
modules/<module>/
├── index.ts                     # optional — barrel of what other modules import (users: schemas, module)
├── <module>.controller.ts       # @Controller("<plural>") e.g. users
├── <module>.service.ts
├── <module>.module.ts
├── schemas/
│   ├── index.ts                         # re-exports all schemas and their types
│   └── <name>.schema.ts                # e.g. create-user.schema.ts, user.schema.ts
├── mappers/
│   ├── index.ts
│   └── <entity>.mapper.ts              # DTO ↔ *Data ↔ domain
├── guards/                              # optional — module-specific guards
│   └── <name>.guard.ts
├── strategies/                          # optional — Passport strategies
│   └── <name>.strategy.ts
├── types/                               # optional — types other modules import
│   └── index.ts
└── repositories/
    ├── index.ts
    ├── <module>.repository.interface.ts
    ├── <module>.repository.token.ts
    └── types/
        ├── index.ts
        ├── <entity>.record.ts
        └── <entity>.types.ts
```

The Prisma implementation lives in `src/infra/prisma/repositories/` and is provided to the module via its DI token.

---

## Imports

The one alias is `@/*`, which is `src/*` (`docs/standards.md`, "Imports"): `@/common/schemas`, `@/modules/users/repositories`, `@/config`, `@/tests/fixtures/users`. A file imports a sibling or a barrel with `./`; `../` is an error, and so is `@common`, `@infra`, `@modules`, `@config` or `@tests`.

---

## Rules

- Import through `@/*`; `./` only for a sibling file or a barrel; never `../`
- Controllers must not contain business logic — delegate to services
- Services must not import Prisma directly — interact via repository interface
- Repositories (infra) must not contain business logic
- Every `@Body`, `@Query` and `@Param` passes its Zod schema to the decorator (see Schemas / Validation)
- Types inferred from Zod schemas: `z.infer<typeof schema>` for a request, `z.input<typeof schema>` for a response
- Injection tokens are `Symbol` constants defined in `<module>.repository.token.ts`
- `@Public()` must be explicit — all routes are JWT-protected by default
- Read config through `ConfigService<Env, true>` (inject it, or use `registerAsync`/`forRootAsync` factories), never at module load
- Never read `process.env` directly outside of `config.ts`; scripts outside the app (`seed.ts`, `prisma.config.ts`) only hand it to a `config.ts` validator
- Use `@CurrentUser()` in controllers instead of `@Request()`
- Prefer one object parameter once a function takes two or more arguments (`usersService.update({ actor, id, dto })`); handlers, guards, pipes, filters and strategies keep the signature Nest gives them (`docs/standards.md`, "Functions")

---

## Schemas / Validation

Request and response shapes are Zod schemas, one per file in the module's `schemas/` folder, each with its type inferred next to it. The same schema validates the input, documents it in Swagger and, for a response, decides which fields leave.

```typescript
// modules/users/schemas/create-user.schema.ts (emailSchema, with its description, is defined above it)
import { textSchema } from "@/common/schemas";
import { Role } from "@/modules/users/repositories";
import { z } from "zod";

export const createUserSchema = z
	.strictObject({
		email: emailSchema,
		name: textSchema.min(1).nullish().meta({ description: "User name" }),
		password: z.string().min(8).meta({ description: "User password" }),
		role: z.enum(Role).optional().meta({
			description: "User role. Only admins can set it.",
			default: Role.USER,
		}),
	})
	.meta({ id: "CreateUserDto" });

export type CreateUserDto = z.infer<typeof createUserSchema>;
```

```typescript
@Post()
@Roles(Role.ADMIN)
@SerializeOptions({ schema: userSchema })
@ApiCreatedResponse({ standardSchema: userSchema })
async create(@Body({ schema: createUserSchema }) dto: CreateUserDto): Promise<UserDto> {
	return await this.usersService.create(dto);
}
```

Rules:

- Every `@Body`, `@Query` and `@Param` passes its schema: `@Body({ schema })`, `@Param({ schema })`, `@Param("id", { schema })`. The global `SchemaValidationPipe` (`src/common/pipes/`) answers 500 for one without a schema instead of letting the input through (a `@Param("id", ParseIntPipe)` too: use `z.coerce.number().int()`), and the contract tests fail before that: `validation.e2e.ts` runs `findUnvalidatedParams` on every controller of the app.
- Only `@Body`, `@Query` and `@Param` are validated. `@Req()`, `@Headers()`, `@UploadedFile()`, custom param decorators (`@CurrentUser()`) and a `z.any()` or `z.unknown()` schema reach the handler unchecked: never read client input through them.
- Request objects are `z.strictObject`, so an unknown field answers 400. Bodies are never coerced: a number sent for a string is a 400. A nullable column takes `.nullish()`, so `null` clears it.
- A rule on a value that is already stored (an email, a username) never gets stricter than the one that saved it: login takes any non-empty email, and new emails use the pattern in `create-user.schema.ts` (one `@`, no quotes or inner spaces, a dot in the domain, Unicode included), which accepts the addresses `IsEmail` did (`josé@example.com`, `a!b@example.com`) except quoted local parts.
- An email is stored in one form, the one `normalizeEmail` (`@/common/utils`) returns: no ASCII space around it, `A` to `Z` in lower case, any other character as it was sent. JavaScript and Postgres disagree on the case of some other letters and on what a space is, so `JOSÉ@example.com` becomes `josÉ@example.com`, a different email from `josé@example.com`. A schema that takes an email to save ends in `.overwrite(normalizeEmail)`; a lookup by exact email normalizes its argument, as `UsersService.findByEmail` does. Never use `trim()` or `toLowerCase()` for it: the database has the same rule in a `CHECK`, and answers 500 to any other form.
- A string a user sends that is stored or searched (email, name, `search`, an id in the path) is built on `textSchema` or refined with `hasNoControlCharacters` (`@/common/schemas`): a control character such as NUL answers 400, where Postgres would fail with a 500. Query and route params arrive as strings, so their numbers use `z.coerce.number()`, with `.default()` when optional.
- Invalid input answers `400` with code `VALIDATION_ERROR` and each field's errors in `details` (see Errors).
- A response schema is a plain `z.object`, which strips what it doesn't list. The global `StandardSchemaSerializerInterceptor` passes what a handler returns through the schema of its `@SerializeOptions({ schema })`, so a password, refresh token or `deletedAt` never leaves, even when a handler returns a whole record.
- Every route handler has `@SerializeOptions({ schema })`, on the handler or its controller, unless it answers `@HttpCode(HttpStatus.NO_CONTENT)` and sends no body. `validation.e2e.ts` runs `findUnserializedHandlers` on every controller and fails on one without. A handler that writes the response itself with `@Res()` isn't covered: don't.
- Dates in a response use `dateTimeSchema` (`@/common/schemas`): a `Date` in the app, an ISO 8601 string on the wire.
- Request types are `z.infer<typeof schema>` (what the pipe hands the handler); response types are `z.input<typeof schema>` (what the handler returns, before the serializer).
- `.meta({ id: "CreateUserDto" })` names the Swagger component of a request or response object, and `.meta({ description })` documents a field. Swagger reads the schemas: no `@ApiProperty`.
- Always export schemas and their types via the folder's `index.ts` barrel.
- Every controller has `@ApiTags`. Every method has `@ApiOperation`, its success response with the response schema (`@ApiOkResponse({ standardSchema })`, `@ApiCreatedResponse`, or `@ApiResponse({ status, standardSchema })` when it answers 200 to a `POST`; a 204 takes `@ApiNoContentResponse` or `@ApiResponse({ status: 204 })`), `@ApiBadRequestResponse` on every route with a body, a query or a path param, which is invalid with a control character such as `%00` (today every route of `users` but `GET /users/me`, plus `POST /auth/login` and `POST /auth/refresh`; `GET /users/me` and `POST /auth/logout` have none), and the error responses it can answer (401, 403, 404, 409, 429). An error response needs only its status and description: `openapi.ts` gives each one the error envelope, and adds a `default` response for the rest.

---

## Errors

Every error answers the same body, built by `AllExceptionsFilter` (`src/common/filters/`):

```json
{
	"statusCode": 409,
	"code": "CONFLICT",
	"message": "This email is already in use",
	"details": { "field": "email" }
}
```

Two cases don't: a `StreamableFile` whose stream fails before the headers answers a plain-text 400, and a handler that set `Content-Type` with `@Res({ passthrough: true })` and then threw keeps that header.

`code` is what a client branches on (`ErrorCode` in `src/common/errors/`); `message` is English text, and `details` is there only when there is something to add.

- Throw Nest's exceptions (`NotFoundException`, `ForbiddenException`...) when the status says enough: the code follows the status. Throw `DomainException` (`{ status, code, message, details, headers }`) for a failure a client has to tell apart, after adding its code to `ErrorCode`. `headers` is for a response header the failure needs, such as `Retry-After`.
- A 5xx never sends a stack or a database detail, nor the message of anything but a `DomainException`, whose message and details always reach the client. The filter logs the error of every 5xx. The log keeps its type, message, code, stack and causes, and no other property; a Prisma error's message is left out, since it quotes the query. So never put request data or a secret in an error message.
- A 401 only ever means the token is missing or no longer good, or the login failed: a client answers it by refreshing the token or signing in. A signed-in user who sends a wrong current password gets a 400 `INVALID_CREDENTIALS`.
- A new unique index gets its message and field in `UNIQUE_CONSTRAINTS`, in the filter, by index name. `P2003` answers 409 and `P2025` 404; any other database error is a 500.
- A 400 about fields carries `details.fields` (messages) and `details.issues` (codes and params), by dotted path, in the same order. `toFieldIssueDetails` makes both from the Zod issues. A field inside an array keeps its index (`items.0.name`), and so does an element that should be an object (`items.1`); an invalid scalar element is reported once, on the array (`tags`). A problem with the whole input has the key `""`.
- The field codes are `FieldIssueCode`, named after the `class-validator` decorators:

| Schema                                                | Code (params)                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| wrong type, or a missing field, with no format        | `isString`, `isNumber`, `isInt`, `isBoolean`, `isArray`, `nestedValidation` (object) |
| `.min(1)` on a string or an array                     | `isNotEmpty`, `arrayNotEmpty`                                                        |
| `.min(n)`, `.max(n)` on a string                      | `minLength` (`min`), `maxLength` (`max`)                                             |
| `.min(n)`, `.max(n)` on a number                      | `min` (`min`), `max` (`max`)                                                         |
| `.max(n)` on an array                                 | `arrayMaxSize` (`max`)                                                               |
| `z.enum`, `z.literal`                                 | `isIn` (`values`)                                                                    |
| `z.email`, `z.uuid`, `z.iso.date`, `z.iso.datetime`   | `isEmail`, `isUuid`, `isIso8601`, `isDateTime`                                       |
| unknown key of a `z.strictObject`                     | `whitelistValidation`                                                                |
| `.refine(fn, { params: { issueCode, issueParams } })` | the code it names                                                                    |
| anything else                                         | `invalid`                                                                            |

A missing field, or one of the wrong type, gets what `class-validator` would give. A format gives its own code instead of the type's: `isEmail`, `isUuid`, `isIso8601`, `isDateTime`, and `isInt` for `z.int()` and `z.number().int()`. A `.min(1)` string adds `isNotEmpty` to `isString` when the value is missing or `null`, and only then. Other limits, such as `max` or `maxLength`, are left out. A missing `z.enum` gets `isIn`.

### OpenAPI

`openapi.json`, at the root, is the API contract, committed. After a change to a route, a schema or an error code, run `pnpm openapi:export` and commit the file; `pnpm openapi:check`, which CI runs, fails when it is stale. Both build the app and need no database or `.env`. The file is generated, so Biome ignores it. Its title and description are fixed in `export-openapi.ts`, not read from `API_*`, which only change `/docs`.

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
import type { Env } from "@/config";
import { ConfigService } from "@nestjs/config";

constructor(private readonly config: ConfigService<Env, true>) {}

this.config.get("PORT", { infer: true }); // number
this.config.get("DATABASE_URL", { infer: true }); // DATABASE_URL, or built from DB_*
```

| Key                          | Env var                                                                             | Usage                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `PORT`                       | `PORT`                                                                              | HTTP server port                                                               |
| `NODE_ENV`                   | `NODE_ENV`                                                                          | `development`, `production` or `test`: log level, Swagger, CORS default        |
| `DB_*`                       | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`                           | Database connection when `DATABASE_URL` is unset; the Docker Compose Postgres  |
| `DATABASE_URL`               | `DATABASE_URL`                                                                      | Prisma connection string (default: built from `DB_*`)                          |
| `JWT_ACCESS_SECRET`          | `JWT_ACCESS_SECRET`                                                                 | Access token secret (32+ chars, no placeholder in prod)                        |
| `JWT_REFRESH_SECRET`         | `JWT_REFRESH_SECRET`                                                                | Refresh token secret (32+ chars, differs from access)                          |
| `JWT_ACCESS_EXPIRES_IN`      | `JWT_ACCESS_EXPIRES_IN`                                                             | Access token TTL, with a unit (`15m`)                                          |
| `JWT_REFRESH_EXPIRES_IN`     | `JWT_REFRESH_EXPIRES_IN`                                                            | Refresh token TTL, with a unit (`7d`)                                          |
| `CORS_ORIGINS`               | `CORS_ORIGINS`                                                                      | Allowed origins, comma-separated (parsed into a list)                          |
| `TRUST_PROXY_HOPS`           | `TRUST_PROXY_HOPS`                                                                  | Reverse proxies in front of the app (default 0); see `docs/deploy.md`          |
| `LOGIN_FAILURE_LIMIT_PER_IP` | `LOGIN_FAILURE_LIMIT_PER_IP`                                                        | Failed logins per client address in 15 minutes, over every email (default 100) |
| `API_*`                      | `API_TITLE`, `API_VERSION`, `API_DESCRIPTION`, `API_SERVER_URL`, `API_SERVER_TITLE` | Swagger metadata, all optional                                                 |

`DB_SSL_MODE` (`verify-full`, `no-verify` or `disable`) and `DB_SSL_CA` are applied to the URL before it reaches `Env`; see `docs/deploy.md`, "Database connection".

`SHADOW_DATABASE_URL` is read only by `prisma.config.ts`; the app never sees it. `pnpm db:drift` and `pnpm db:migrate` wipe that database (`docs/standards.md`, "CI").

`ADMIN_EMAIL` and `ADMIN_PASSWORD` are read only by the seed script, through `validateSeedEnv`; they aren't part of `Env`.

---

## Framework-specific (NestJS)

- **Modules:** every domain is a NestJS module registered in `AppModule`
- **Global guards:** `JwtAuthGuard` then `RolesGuard` are applied globally; use `@Public()` to opt out and `@Roles(Role.ADMIN)` to restrict
- **Global pipe:** `SchemaValidationPipe` validates every `@Body`, `@Query` and `@Param` against its Zod schema and rejects unknown fields
- **Global interceptor:** `StandardSchemaSerializerInterceptor` sends only the fields of the response schema in `@SerializeOptions({ schema })`
- **Swagger:** configured in `app.setup.ts` at `/docs`, off in production; annotate all controllers, and give each schema object a `.meta({ id })`
- **Prisma:** `PrismaModule` is global — never import it more than once
- **Security headers:** `helmet` in `app.setup.ts`, on every response; a page that needs a looser policy loosens it for its own path only, like `/docs`
- **CORS:** configured in `app.setup.ts` from `CORS_ORIGINS`; when it is empty, dev allows localhost:3000 (Next.js) and :5173 (Vite) and production allows none
- **Biome + ESLint:** Biome for formatting, import order and fast checks; ESLint for the type-checked TypeScript rules and the test rules
