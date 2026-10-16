import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { calendarConfig } from './calendar.config';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { GoogleCalendarCallbackController } from './google-calendar-callback.controller';
import { GoogleCalendarSyncService } from './google-calendar-sync.service';
import {
  GOOGLE_CALENDAR_FETCH,
  GoogleCalendarClient,
  type FetchFn,
} from './integrations/google-calendar.client';

const globalFetch: FetchFn = (input, init) => fetch(input, init);

/** Calendar module — events CRUD + Google Calendar sync (read-only, one-way). Phase 1. */
@Module({
  imports: [ConfigModule.forFeature(calendarConfig)],
  controllers: [CalendarController, GoogleCalendarCallbackController],
  providers: [
    CalendarService,
    GoogleCalendarSyncService,
    GoogleCalendarClient,
    { provide: GOOGLE_CALENDAR_FETCH, useValue: globalFetch },
  ],
  // The account-deletion flow must revoke the Google grant too (DATA_LIFECYCLE.md §3).
  exports: [GoogleCalendarSyncService],
})
export class CalendarModule {}
