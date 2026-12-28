ALTER TABLE "FoodLog" ADD COLUMN IF NOT EXISTS "clientLogId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "FoodLog_userId_clientLogId_key"
    ON "FoodLog"("userId", "clientLogId");
