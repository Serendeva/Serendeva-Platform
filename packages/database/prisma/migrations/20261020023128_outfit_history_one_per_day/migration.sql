-- Hand-written (Prisma cannot express functional indexes; DATA_LIFECYCLE.md §7 carve-out).
-- At most one wear entry per user + outfit per UTC day: a double tap, a retry or two devices
-- cannot inflate the wear counters that the recommender uses for non-repetition. `wornAt` is a
-- timestamp without time zone holding UTC, so the date cast is immutable (indexable) and is the
-- UTC day. The wear endpoint reads the clashing row back when this index rejects an insert.
CREATE UNIQUE INDEX "outfit_history_one_per_day_key"
  ON "outfit_history" ("userId", "outfitId", (CAST("wornAt" AS date)));
