import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { CalendarController } from '../calendar.controller';
import { CalendarModule } from '../calendar.module';
import { GoogleCalendarCallbackController } from '../google-calendar-callback.controller';
import { GoogleCalendarSyncService } from '../google-calendar-sync.service';
import { GoogleCalendarClient } from '../integrations/google-calendar.client';

const prisma = { calendarConnection: { findUnique: vi.fn(async () => null) } };

/** Stands in for the @Global PrismaModule/StorageModule that AppModule provides in the real app. */
@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: prisma },
    { provide: StorageService, useValue: {} },
  ],
  exports: [PrismaService, StorageService],
})
class InfrastructureStubModule {}

async function compile() {
  return Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      InfrastructureStubModule,
      CalendarModule,
    ],
  }).compile();
}

// Wiring test for the REAL module (the other specs construct classes by hand): the DI graph
// must resolve, and it must do so with no Google credentials set -- that is the state CI and
// every teammate's machine boot in.
describe('CalendarModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('resolves its controllers and services without any Google configuration', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', '');
    vi.stubEnv('GOOGLE_CALENDAR_REDIRECT_URI', '');
    vi.stubEnv('FIELD_ENCRYPTION_KEY', '');

    const moduleRef = await compile();

    expect(moduleRef.get(CalendarController)).toBeInstanceOf(CalendarController);
    expect(moduleRef.get(GoogleCalendarCallbackController)).toBeInstanceOf(
      GoogleCalendarCallbackController,
    );
    expect(moduleRef.get(GoogleCalendarClient).isConfigured).toBe(false);

    // Unconfigured sync degrades per-request instead of failing the boot.
    const sync = moduleRef.get(GoogleCalendarSyncService);
    await expect(sync.syncOrAuthorize('usr_1')).rejects.toMatchObject({ status: 503 });
    await expect(sync.getStatus('usr_1')).resolves.toMatchObject({ connected: false });
  });

  it('reads GOOGLE_CALENDAR_* and FIELD_ENCRYPTION_KEY from the environment', async () => {
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'calendar-client-id');
    vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'calendar-client-secret');
    vi.stubEnv(
      'GOOGLE_CALENDAR_REDIRECT_URI',
      'http://localhost:3001/api/v1/calendar/sync/google/callback',
    );
    vi.stubEnv('FIELD_ENCRYPTION_KEY', 'ab'.repeat(32));

    const moduleRef = await compile();

    expect(moduleRef.get(GoogleCalendarClient).isConfigured).toBe(true);
    const result = await moduleRef.get(GoogleCalendarSyncService).syncOrAuthorize('usr_1');
    expect(result.status).toBe('AUTHORIZATION_REQUIRED');
    const url = new URL((result as { authorizationUrl: string }).authorizationUrl);
    expect(url.searchParams.get('client_id')).toBe('calendar-client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/api/v1/calendar/sync/google/callback',
    );
  });
});
