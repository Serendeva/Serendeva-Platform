-- AlterTable
ALTER TABLE "processing_jobs" ADD COLUMN     "inputHash" TEXT;

-- CreateTable
CREATE TABLE "try_on_renders" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "avatarId" TEXT NOT NULL,
    "outfitId" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "previewKey" TEXT NOT NULL,
    "sceneKey" TEXT,
    "thumbnailKey" TEXT,
    "jobId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "try_on_renders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "try_on_renders_avatarId_idx" ON "try_on_renders"("avatarId");

-- CreateIndex
CREATE UNIQUE INDEX "try_on_renders_userId_outfitId_key" ON "try_on_renders"("userId", "outfitId");

-- AddForeignKey
ALTER TABLE "try_on_renders" ADD CONSTRAINT "try_on_renders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "try_on_renders" ADD CONSTRAINT "try_on_renders_avatarId_fkey" FOREIGN KEY ("avatarId") REFERENCES "avatars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "try_on_renders" ADD CONSTRAINT "try_on_renders_outfitId_fkey" FOREIGN KEY ("outfitId") REFERENCES "outfits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma cannot express partial indexes; DATA_LIFECYCLE.md §7 carve-out).
-- At most one in-flight try-on render per (user, outfit): makes the "JOB_ALREADY_ACTIVE" check
-- atomic. Terminal jobs (COMPLETED / FAILED) fall out of the index, so re-rendering stays possible.
CREATE UNIQUE INDEX "processing_jobs_active_try_on_key"
  ON "processing_jobs" ("userId", "entityId")
  WHERE "type" = 'avatar:render-try-on' AND "status" IN ('QUEUED', 'PROCESSING');
