-- CreateEnum
CREATE TYPE "DataExportStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "data_exports" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "DataExportStatus" NOT NULL DEFAULT 'PENDING',
    "objectKey" TEXT,
    "sizeBytes" INTEGER,
    "errorCode" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "data_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_exports_userId_requestedAt_idx" ON "data_exports"("userId", "requestedAt" DESC);

-- AddForeignKey
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express partial indexes; DATA_LIFECYCLE.md §7 carve-out).
-- At most one in-flight export per user: makes "EXPORT_ALREADY_RUNNING" atomic, so two requests
-- racing each other cannot both start. READY and FAILED rows fall out of the index.
CREATE UNIQUE INDEX "data_exports_pending_user_key"
  ON "data_exports" ("userId")
  WHERE "status" = 'PENDING';
