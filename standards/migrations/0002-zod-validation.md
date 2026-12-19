---

title: Validate requests and serialize responses with Zod
stacks: [nest, next, vite]
breaking: true
---

## What changed

For every stack, `docs/standards.md` now says validation uses Zod: environment variables and the data that crosses a boundary are Zod schemas, and the type comes from the schema. The rest of this migration is for nest projects.

- `class-validator` and `class-transformer` are gone. Request and response shapes are Zod schemas in each module's `schemas/` folder (`create-user.schema.ts` exports `createUserSchema` and `type CreateUserDto = z.infer<typeof createUserSchema>`). The `dto/` folders are removed.
- The global pipe is `SchemaValidationPipe` (`src/common/pipes/`), a subclass of Nest's `StandardSchemaValidationPipe`. Each `@Body`, `@Query` and `@Param` passes its schema to the decorator: `@Body({ schema: createUserSchema })`. Request objects are `z.strictObject`, so unknown fields answer 400 as before; query and route params are coerced with `z.coerce`.
- A `@Body`, `@Query` or `@Param` without a schema now answers 500 instead of reaching the handler unvalidated, and `src/tests/e2e/validation.e2e.ts` fails the suite when one exists (`findUnvalidatedParams` over every controller the app registers). That includes a param with only a pipe: `@Param("id", ParseIntPipe)` now answers 500; give it a schema instead, `@Param("id", { schema: z.coerce.number().int() })`.
- Only `@Body`, `@Query` and `@Param` are validated. `@Req()`, `@Headers()`, `@UploadedFile()`, custom param decorators and a `z.any()` schema reach the handler unchecked.
- The 400 body keeps its shape, `{ "statusCode": 400, "error": "Bad Request", "message": string[] }`, built by `validationExceptionFactory`. The messages are now `<field>: <problem>` from Zod (`"email: Invalid email address"`, `"role: Unrecognized key"`) instead of class-validator's (`"email must be an email"`, `"property role should not exist"`).
- Responses go through the global `StandardSchemaSerializerInterceptor`. A handler declares its response schema with `@SerializeOptions({ schema })`, and only the fields that schema lists leave the API, so a password or refresh token returned by mistake is dropped. Every route that sends a body needs one: `findUnserializedHandlers` in `validation.e2e.ts` fails on a handler without, unless it answers `@HttpCode(HttpStatus.NO_CONTENT)`. Dates use `dateTimeSchema` (`src/common/schemas/`) and are still sent as ISO 8601 strings.
- Swagger reads the schemas: `@ApiOkResponse({ standardSchema })` replaces `@ApiOkResponse({ type })`, `.meta({ id: "CreateUserDto" })` keeps the component name, `.meta({ description })` replaces `@ApiProperty({ description })`.

## Why

One library for every validation: the environment was already a Zod schema, and the boilerplates validate with Zod in the three stacks. A schema is also the type, the Swagger document and the response allowlist, where a class needed decorators for each of those and still sent every field a handler returned.

## Steps

A next or vite project only takes the last step. A nest project takes them all.

1. Update the packages and drop the old ones. You need `@nestjs/common` 12 with `StandardSchemaValidationPipe` and `@nestjs/swagger` 12.1 or newer. Keep `reflect-metadata`.

   ```sh
   pnpm add zod@^4
   pnpm remove class-validator class-transformer
   ```

2. Copy from `boilerplate-nest` into the project, unchanged:
   - `src/common/pipes/` (`schema-validation.pipe.ts`, `validation-exception.factory.ts`, `find-unvalidated-params.ts`, `find-unserialized-handlers.ts`, `controller-methods.ts`, `index.ts` and their `.spec.ts`)
   - `src/common/schemas/` (`date-time.schema.ts`, `text.schema.ts`, `index.ts`)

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

   | class-validator / class-transformer                                | Zod                                                                                                                                                                                                                                                                                                                                                           |
   | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | the class (request)                                                | `z.strictObject({ ... }).meta({ id: "<ClassName>" })`                                                                                                                                                                                                                                                                                                         |
   | the class (response)                                               | `z.object({ ... }).meta({ id: "<ClassName>" })` (strips)                                                                                                                                                                                                                                                                                                      |
   | `@IsString()`                                                      | `z.string()`                                                                                                                                                                                                                                                                                                                                                  |
   | `@IsNotEmpty()` / `@MinLength(n)`                                  | `.min(1)` / `.min(n)`                                                                                                                                                                                                                                                                                                                                         |
   | `@IsEmail()`                                                       | no exact equivalent: `z.email()` alone is stricter and refuses addresses `IsEmail` saved (`josé@example.com`, `a!b@example.com`). Use `z.email({ pattern })` with the pattern of `src/modules/users/schemas/create-user.schema.ts` (Unicode, a dot in the domain) for new addresses, and `textSchema.min(1)` where a stored address is only looked up (login) |
   | `@IsEnum(E)`                                                       | `z.enum(E)`                                                                                                                                                                                                                                                                                                                                                   |
   | `@IsOptional()`                                                    | `.optional()`; `@IsOptional()` also let `null` through, so a nullable column (a name) takes `.nullish()`                                                                                                                                                                                                                                                      |
   | `@Type(() => Number) @IsInt() @Min(a) @Max(b)` in a query or param | `z.coerce.number().int().min(a).max(b)`, with `.default(x)` for a property initializer                                                                                                                                                                                                                                                                        |
   | `PartialType(CreateXDto)`                                          | `createXSchema.partial().meta({ id: "UpdateXDto" })`                                                                                                                                                                                                                                                                                                          |
   | a `Date` property in a response                                    | `dateTimeSchema` from `@common/schemas`                                                                                                                                                                                                                                                                                                                       |
   | `@ApiProperty({ description, example })`                           | `.meta({ description, example })`                                                                                                                                                                                                                                                                                                                             |

   Request types are `z.infer<typeof schema>`. Response types are `z.input<typeof schema>`, because the handler returns `Date`s that the serializer turns into strings. Import the types with `import type` in controllers (they are in decorated signatures).

   A string a user sends that is stored or searched (an email, a name, a search term) uses `textSchema` from `@common/schemas`, or `.refine(hasNoControlCharacters, NO_CONTROL_CHARACTERS)` on a format such as `z.email()`: a NUL would otherwise reach Postgres and answer 500.

   A rule on a value that is already stored never gets stricter than the one that saved it, or those users can't log in or save their account.

   Don't put `.default()` on a field the service checks for `undefined` (such as `role` in an update): the default would always set it.

5. In each controller:
   - `@Body() dto: X` becomes `@Body({ schema: xSchema }) dto: X`; the same for `@Query()` and `@Param()`. A single value takes the schema as second argument: `@Param("id", { schema: z.string().min(1) }) id: string`.
   - A handler that returns a body gets `@SerializeOptions({ schema: xSchema })` (import it from `@nestjs/common`), `GET /health` included (`src/health.schema.ts` in the boilerplate). A handler without a body answers `@HttpCode(HttpStatus.NO_CONTENT)`.
   - A param with only a pipe, such as `@Param("id", ParseIntPipe) id: number`, becomes `@Param("id", { schema: z.coerce.number().int() }) id: number`.
   - `@ApiOkResponse({ type: XDto })` (and the other `@Api*Response` with `type`) becomes `@ApiOkResponse({ standardSchema: xSchema })`.
   - Drop an `@ApiParam` whose description is now in the param schema's `.meta({ description })`.

6. In services, mappers and other files, import the types from `./schemas` (or `../schemas`) instead of `./dto`.

7. Tests:
   - Add `listControllers` to `src/tests/e2e/app.ts` and copy `src/tests/e2e/validation.e2e.ts` from the boilerplate; it fails while any `@Body`, `@Query` or `@Param` has no schema, or a route that sends a body has no `@SerializeOptions({ schema })`.
   - Add `"src/common/pipes/**": FLOOR` to `coverage.thresholds` in `vitest.config.mts`, and the row `Input validation (requests) | src/common/pipes/** | src/common/pipes/**` to section 2 of `docs/testing-stack.md`.
   - A contract that asserted class-validator messages now asserts the Zod ones (`"<field>: <problem>"`). Add a 400 case for an unknown field, a wrong type and a missing field to each route with a body or a query.

8. Update `docs/conventions.md` and `docs/architecture.md` (the DTO naming, the module scaffold, the validation section and the global pipe), as in the boilerplate.

9. Tell the API's clients what changed for them: the 400 messages read differently (same body shape), a body field is no longer converted to the declared type (`"password": 12345678` is a 400 instead of the string `"12345678"`), `null` for an optional field that isn't nullable is a 400, and a request without a JSON object body is a 400 that says so.

10. Copy the shared files and `standards/manifest.json` from the boilerplate, and set `standards.migration` to `"0002"`.

## Check

- `pnpm check`, `pnpm test:coverage` (with `pnpm db:up`), `pnpm test:e2e` and `pnpm build` pass.
- `grep -rnE "class-validator|class-transformer" src package.json` finds nothing.
- `src/tests/e2e/validation.e2e.ts` passes; remove the schema from one `@Body` and it fails, and that route answers 500; remove one `@SerializeOptions` and it fails.
- A user whose stored email is `josé@example.com` still logs in.
- In a next or vite project, `pnpm standards` passes after the copy.
- `GET /docs-json` keeps the same paths, operations and component names as before; the differences are the more precise types (`integer`, `format: email`, `minLength`, `nullable`, `additionalProperties: false`) and response schemas where a route had none.
- A route that returns a user answers without `password`, `refreshToken` or `deletedAt`.
