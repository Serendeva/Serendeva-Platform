-- Hand-written (Prisma cannot express partial indexes; DATA_LIFECYCLE.md §7 carve-out).
-- At most one in-flight body-measurement run per user: makes "start a detection unless one is
-- active" atomic for concurrent POST /users/me/body-metrics/detect calls (a double tap must not
-- upload two sets of body photos). Terminal jobs (COMPLETED / FAILED) fall out of the index, so
-- the next scan is always possible.
CREATE UNIQUE INDEX "processing_jobs_active_body_measure_key"
  ON "processing_jobs" ("userId")
  WHERE "type" = 'body:measure' AND "status" IN ('QUEUED', 'PROCESSING');
