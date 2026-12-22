# Duplicate emails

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
