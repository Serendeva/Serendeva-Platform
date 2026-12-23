-- #315: a record of every suspension and lift (who, when, why), deleted with the account.
CREATE TYPE "SuspensionAction" AS ENUM ('SUSPENDED', 'LIFTED');

CREATE TABLE "suspension_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "SuspensionAction" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suspension_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "suspension_events_userId_createdAt_idx" ON "suspension_events"("userId", "createdAt");

ALTER TABLE "suspension_events" ADD CONSTRAINT "suspension_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
