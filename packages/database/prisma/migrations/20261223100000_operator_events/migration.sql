-- #315: a record of what an operator did to an account (suspend, lift, request erasure, export): who,
-- when and why. Deleted with the account.
CREATE TYPE "OperatorEventAction" AS ENUM ('SUSPENDED', 'LIFTED', 'ERASURE_REQUESTED', 'EXPORTED');

CREATE TABLE "operator_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "OperatorEventAction" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operator_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "operator_events_userId_createdAt_idx" ON "operator_events"("userId", "createdAt");

ALTER TABLE "operator_events" ADD CONSTRAINT "operator_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
