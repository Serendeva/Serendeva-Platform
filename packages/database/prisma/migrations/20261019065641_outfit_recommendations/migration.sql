-- AlterTable
ALTER TABLE "outfits" ADD COLUMN     "modelVersion" TEXT,
ADD COLUMN     "reasoning" TEXT,
ADD COLUMN     "requestType" TEXT;

-- Hand-written (Prisma cannot express partial indexes; DATA_LIFECYCLE.md §7 carve-out).
-- At most one in-flight outfit recommendation run per user: makes "start a run unless one is
-- active" atomic for concurrent GET /outfits/suggestions/daily calls. Terminal jobs
-- (COMPLETED / FAILED) fall out of the index, so the next day's run is always possible.
CREATE UNIQUE INDEX "processing_jobs_active_outfit_recommend_key"
  ON "processing_jobs" ("userId")
  WHERE "type" = 'outfit:recommend' AND "status" IN ('QUEUED', 'PROCESSING');
