-- Soft-deleted users keep their row, so only active emails must be unique.

-- DropIndex
DROP INDEX "User_email_key";

-- CreateIndex
CREATE UNIQUE INDEX "User_email_active_key" ON "User"("email") WHERE ("deletedAt" IS NULL);
