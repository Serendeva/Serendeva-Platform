-- Hand-written (Prisma cannot express partial unique indexes; DATA_LIFECYCLE.md §7 carve-out).
--
-- A planned outfit sits in one slot: the day's general slot (no event) or its event's slot. At most
-- one outfit per slot, enforced here rather than by a read-then-write in the service, so two
-- concurrent requests cannot both win. The API reads the clashing row back to tell "the same plan
-- again" (200) from "a different outfit" (409 SCHEDULE_SLOT_TAKEN).
CREATE UNIQUE INDEX "outfit_schedules_general_slot_key"
  ON "outfit_schedules" ("userId", "date")
  WHERE "calendarEventId" IS NULL;

CREATE UNIQUE INDEX "outfit_schedules_event_slot_key"
  ON "outfit_schedules" ("userId", "calendarEventId")
  WHERE "calendarEventId" IS NOT NULL;

-- An event's plan goes with the event. With the old ON DELETE SET NULL, deleting an event turned its
-- plan into a general-day entry; if that day already had one the general-slot index above rejected
-- the update and the event could not be deleted (by the user, by a Google sync or by a disconnect).
ALTER TABLE "outfit_schedules" DROP CONSTRAINT "outfit_schedules_calendarEventId_fkey";
ALTER TABLE "outfit_schedules"
  ADD CONSTRAINT "outfit_schedules_calendarEventId_fkey"
  FOREIGN KEY ("calendarEventId") REFERENCES "calendar_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
