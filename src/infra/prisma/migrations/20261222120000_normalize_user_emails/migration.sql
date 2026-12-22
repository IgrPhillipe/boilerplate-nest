-- Emails are stored without spaces around them and with A to Z in lower case,
-- so "User_email_active_key" also refuses two emails that differ only in that.
-- The rule is the one of normalizeEmail (src/common/utils/normalize-email.ts).
-- COLLATE "C" changes only A to Z, whatever the locale of the database.
--
-- One DO block, so it all happens or none of it does. The lock keeps a running
-- app from adding a duplicate between the count and the update.
DO $$
DECLARE
  conflicts BIGINT;
BEGIN
  LOCK TABLE "User" IN ACCESS EXCLUSIVE MODE;

  -- Which of two accounts keeps the email is for a person to decide. The
  -- message has no email, since it ends up in the logs.
  SELECT coalesce(sum(accounts), 0)
    INTO conflicts
    FROM (
      SELECT count(*) AS accounts
        FROM "User"
       WHERE "deletedAt" IS NULL
       GROUP BY lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C")
      HAVING count(*) > 1
    ) AS duplicates;

  IF conflicts > 0 THEN
    RAISE EXCEPTION '% active accounts share their email with another one, once spaces around it and capitals are ignored. Nothing was changed. See "Duplicate emails" in README.md.', conflicts;
  END IF;

  UPDATE "User"
     SET "email" = lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C")
   WHERE "email" <> lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C");

  ALTER TABLE "User" ADD CONSTRAINT "User_email_normalized_check"
    CHECK ("email" = lower(btrim("email", E' \t\n\x0B\f\r') COLLATE "C"));
END $$;
