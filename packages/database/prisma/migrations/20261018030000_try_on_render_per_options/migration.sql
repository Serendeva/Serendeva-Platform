-- The try-on render cache is disposable (a miss just re-queues a render), so existing rows are
-- dropped rather than backfilled; this lets the new NOT NULL option columns be added without defaults.
DELETE FROM "try_on_renders";

-- AlterTable
ALTER TABLE "try_on_renders" ADD COLUMN     "output" TEXT NOT NULL,
ADD COLUMN     "pose" TEXT NOT NULL;

-- DropIndex
DROP INDEX "try_on_renders_userId_outfitId_key";

-- CreateIndex
CREATE UNIQUE INDEX "try_on_renders_userId_outfitId_output_pose_key" ON "try_on_renders"("userId", "outfitId", "output", "pose");
