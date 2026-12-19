---

title: Validate requests and serialize responses with Zod
stacks: [nest]
breaking: true
---

## What changed

- `class-validator` and `class-transformer` are gone. Request and response shapes are Zod schemas in each module's `schemas/` folder (`create-user.schema.ts` exports `createUserSchema` and `type CreateUserDto = z.infer<typeof createUserSchema>`). The `dto/` folders are removed.
- The global pipe is `SchemaValidationPipe` (`src/common/pipes/`), a subclass of Nest's `StandardSchemaValidationPipe`. Each `@Body`, `@Query` and `@Param` passes its schema to the decorator: `@Body({ schema: createUserSchema })`. Request objects are `z.strictObject`, so unknown fields answer 400 as before; query and route params are coerced with `z.coerce`.
- A `@Body`, `@Query` or `@Param` without a schema now answers 500 instead of reaching the handler unvalidated, and `src/tests/e2e/validation.e2e.ts` fails the suite when one exists (`findUnvalidatedParams` over every controller the app registers).
- The 400 body keeps its shape, `{ "statusCode": 400, "error": "Bad Request", "message": string[] }`, built by `validationExceptionFactory`. The messages are now `<field>: <problem>` from Zod (`"email: Invalid email address"`, `"role: Unrecognized key"`) instead of class-validator's (`"email must be an email"`, `"property role should not exist"`).
- Responses go through the global `StandardSchemaSerializerInterceptor`. A handler declares its response schema with `@SerializeOptions({ schema })`, and only the fields that schema lists leave the API, so a password or refresh token returned by mistake is dropped. Dates use `dateTimeSchema` (`src/common/schemas/`) and are still sent as ISO 8601 strings.
- Swagger reads the schemas: `@ApiOkResponse({ standardSchema })` replaces `@ApiOkResponse({ type })`, `.meta({ id: "CreateUserDto" })` keeps the component name, `.meta({ description })` replaces `@ApiProperty({ description })`.

## Why

One library for every validation: the environment was already a Zod schema, and the boilerplates validate with Zod in the three stacks. A schema is also the type, the Swagger document and the response allowlist, where a class needed decorators for each of those and still sent every field a handler returned.

## Steps

1. Update the packages and drop the old ones. You need `@nestjs/common` 12 with `StandardSchemaValidationPipe` and `@nestjs/swagger` 12.1 or newer. Keep `reflect-metadata`.

   ```sh
   pnpm add zod@^4
   pnpm remove class-validator class-transformer
   ```

2. Copy from `boilerplate-nest` into the project, unchanged:
   - `src/common/pipes/` (`schema-validation.pipe.ts`, `validation-exception.factory.ts`, `find-unvalidated-params.ts`, `index.ts` and their `.spec.ts`)
   - `src/common/schemas/` (`date-time.schema.ts`, `index.ts`)

   Add `export * from "./pipes";` and `export * from "./schemas";` to `src/common/index.ts`.

3. In `src/app.setup.ts`, replace the `ValidationPipe` block:

   ```ts
   import { SchemaValidationPipe } from "@common/pipes";
   import { StandardSchemaSerializerInterceptor } from "@nestjs/common";
   import { Reflector } from "@nestjs/core";

   app.useGlobalPipes(new SchemaValidationPipe());
   app.useGlobalInterceptors(
   	new StandardSchemaSerializerInterceptor(app.get(Reflector)),
   );
   ```

4. Turn each DTO class into a schema, in `src/modules/<module>/schemas/<action>-<entity>.schema.ts`, with its type next to it, and re-export both from `schemas/index.ts`. Delete the `dto/` folder. The usual decorators map like this:

   | class-validator / class-transformer                                | Zod                                                                                    |
   | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
   | the class (request)                                                | `z.strictObject({ ... }).meta({ id: "<ClassName>" })`                                  |
   | the class (response)                                               | `z.object({ ... }).meta({ id: "<ClassName>" })` (strips)                               |
   | `@IsString()`                                                      | `z.string()`                                                                           |
   | `@IsNotEmpty()` / `@MinLength(n)`                                  | `.min(1)` / `.min(n)`                                                                  |
   | `@IsEmail()`                                                       | `z.email()`                                                                            |
   | `@IsEnum(E)`                                                       | `z.enum(E)`                                                                            |
   | `@IsOptional()`                                                    | `.optional()` (a `null` is now a 400; use `.nullish()` to accept it)                   |
   | `@Type(() => Number) @IsInt() @Min(a) @Max(b)` in a query or param | `z.coerce.number().int().min(a).max(b)`, with `.default(x)` for a property initializer |
   | `PartialType(CreateXDto)`                                          | `createXSchema.partial().meta({ id: "UpdateXDto" })`                                   |
   | a `Date` property in a response                                    | `dateTimeSchema` from `@common/schemas`                                                |
   | `@ApiProperty({ description, example })`                           | `.meta({ description, example })`                                                      |

   Request types are `z.infer<typeof schema>`. Response types are `z.input<typeof schema>`, because the handler returns `Date`s that the serializer turns into strings. Import the types with `import type` in controllers (they are in decorated signatures).

   Don't put `.default()` on a field the service checks for `undefined` (such as `role` in an update): the default would always set it.

5. In each controller:
   - `@Body() dto: X` becomes `@Body({ schema: xSchema }) dto: X`; the same for `@Query()` and `@Param()`. A single value takes the schema as second argument: `@Param("id", { schema: z.string().min(1) }) id: string`.
   - A handler that returns a body gets `@SerializeOptions({ schema: xSchema })` (import it from `@nestjs/common`).
   - `@ApiOkResponse({ type: XDto })` (and the other `@Api*Response` with `type`) becomes `@ApiOkResponse({ standardSchema: xSchema })`.
   - Drop an `@ApiParam` whose description is now in the param schema's `.meta({ description })`.

6. In services, mappers and other files, import the types from `./schemas` (or `../schemas`) instead of `./dto`.

7. Tests:
   - Add `listControllers` to `src/tests/e2e/app.ts` and copy `src/tests/e2e/validation.e2e.ts` from the boilerplate; it fails while any `@Body`, `@Query` or `@Param` has no schema.
   - Add `"src/common/pipes/**": FLOOR` to `coverage.thresholds` in `vitest.config.mts`, and the row `Input validation (requests) | src/common/pipes/** | src/common/pipes/**` to section 2 of `docs/testing-stack.md`.
   - A contract that asserted class-validator messages now asserts the Zod ones (`"<field>: <problem>"`). Add a 400 case for an unknown field, a wrong type and a missing field to each route with a body or a query.

8. Update `docs/conventions.md` and `docs/architecture.md` (the DTO naming, the module scaffold, the validation section and the global pipe), as in the boilerplate.

9. Tell the API's clients what changed for them: the 400 messages read differently (same body shape), a body field is no longer converted to the declared type (`"password": 12345678` is a 400 instead of the string `"12345678"`), `null` for an optional field is a 400, and a request without a JSON object body is a 400 that says so.

## Check

- `pnpm check`, `pnpm test:coverage` (with `pnpm db:up`), `pnpm test:e2e` and `pnpm build` pass.
- `grep -rnE "class-validator|class-transformer" src package.json` finds nothing.
- `src/tests/e2e/validation.e2e.ts` passes; remove the schema from one `@Body` and it fails, and that route answers 500.
- `GET /docs-json` keeps the same paths, operations and component names as before; the differences are only the stricter types (`integer`, `format: email`, `minLength`, `additionalProperties: false`).
- A route that returns a user answers without `password`, `refreshToken` or `deletedAt`.
