# Duplicate emails

The migration `20261222120000_normalize_user_emails` saves every email without spaces around it and with `A` to `Z` in lower case. If two or more active accounts would end up with the same email, it changes nothing and fails, saying how many accounts they are. To fix it, list them:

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

For each email, keep one account and change the email of the others, or delete them as the API does:

```sql
UPDATE "User" SET "email" = 'new-address@example.com' WHERE "id" = '<id>';

UPDATE "User"
SET "deletedAt" = now() AT TIME ZONE 'utc', "refreshToken" = NULL
WHERE "id" = '<id>';
```

Then tell Prisma the failed migration was rolled back, and apply it again:

```bash
pnpm exec prisma migrate resolve --rolled-back 20261222120000_normalize_user_emails
pnpm db:migrate:deploy
```
