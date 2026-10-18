-- CreateIndex
CREATE INDEX "processing_jobs_userId_queuedAt_id_idx" ON "processing_jobs"("userId", "queuedAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "processing_jobs_userId_status_idx" ON "processing_jobs"("userId", "status");
