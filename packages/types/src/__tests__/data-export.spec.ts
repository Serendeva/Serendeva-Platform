import { describe, expect, it } from 'vitest';
import {
  DATA_EXPORT_DAILY_LIMIT,
  DATA_EXPORT_STATUS,
  DATA_EXPORT_TTL_DAYS,
  DATA_EXPORT_VERSION,
  dataExportFileSchema,
  dataExportStatusResponseSchema,
} from '../data-export';
import { collectSchemaKeys } from './schema-keys';

const NOW = '2026-10-23T08:00:00.000Z';

const file = {
  exportVersion: DATA_EXPORT_VERSION,
  generatedAt: NOW,
  truncated: [],
  user: {
    id: 'u1',
    email: 'ada@example.test',
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'CONSUMER',
    skinTone: null,
    isVerified: true,
    createdAt: NOW,
    lastLoginAt: null,
    linkedAccounts: [{ provider: 'google', linkedAt: NOW }],
  },
  consents: { bodyData: { granted: true, grantedAt: NOW } },
  bodyMetrics: null,
  preferences: [{ key: 'preferred_styles', value: ['CASUAL'], updatedAt: NOW }],
  avatar: null,
  garments: [],
  outfits: [],
  outfitHistory: [],
  outfitSchedules: [],
  calendarEvents: [],
  calendarConnection: null,
  authEvents: [{ type: 'PASSWORD_CHANGE', requestedAt: NOW, consumedAt: null }],
  suspensionEvents: [{ action: 'SUSPENDED', reason: 'Spam', createdAt: NOW }],
  processingJobs: [],
};

describe('data export constants', () => {
  it('match the lifecycle docs: 7 days, 3 a day, file version 1', () => {
    expect(DATA_EXPORT_TTL_DAYS).toBe(7);
    expect(DATA_EXPORT_DAILY_LIMIT).toBe(3);
    expect(DATA_EXPORT_VERSION).toBe(1);
  });
});

describe('dataExportStatusResponseSchema', () => {
  const ready = {
    id: 'e1',
    status: DATA_EXPORT_STATUS.READY,
    requestedAt: NOW,
    readyAt: NOW,
    expiresAt: NOW,
    downloadUrl: 'https://files.test/x',
  };

  it('accepts every status, with the optional fields null', () => {
    for (const status of Object.values(DATA_EXPORT_STATUS)) {
      const body = { ...ready, status, readyAt: null, expiresAt: null, downloadUrl: null };
      expect(dataExportStatusResponseSchema.safeParse(body).success).toBe(true);
    }
  });

  it('accepts a ready export with a download link', () => {
    expect(dataExportStatusResponseSchema.safeParse(ready).success).toBe(true);
  });

  it('rejects an unknown status and extra keys', () => {
    expect(dataExportStatusResponseSchema.safeParse({ ...ready, status: 'QUEUED' }).success).toBe(
      false,
    );
    expect(
      dataExportStatusResponseSchema.safeParse({ ...ready, objectKey: 'tmp/exports/u/e.json' })
        .success,
    ).toBe(false);
  });
});

describe('dataExportFileSchema', () => {
  it('accepts a complete export', () => {
    expect(dataExportFileSchema.safeParse(file).success).toBe(true);
  });

  it('rejects another file version', () => {
    expect(dataExportFileSchema.safeParse({ ...file, exportVersion: 2 }).success).toBe(false);
  });

  it('refuses a secret smuggled into a section, at any depth', () => {
    const withExtra = (path: string, extra: Record<string, unknown>): unknown => {
      const copy = structuredClone(file) as Record<string, unknown>;
      const target = copy[path] as Record<string, unknown> | Array<Record<string, unknown>>;
      if (Array.isArray(target)) Object.assign(target[0] ?? {}, extra);
      else Object.assign(target, extra);
      return copy;
    };
    expect(dataExportFileSchema.safeParse(withExtra('user', { passwordHash: 'x' })).success).toBe(
      false,
    );
    expect(
      dataExportFileSchema.safeParse(withExtra('authEvents', { ip: '10.0.0.1' })).success,
    ).toBe(false);
    // The operator's name is staff data, never in the owner's export (#315).
    expect(
      dataExportFileSchema.safeParse(withExtra('suspensionEvents', { actor: 'dimath' })).success,
    ).toBe(false);
    expect(
      dataExportFileSchema.safeParse({
        ...file,
        calendarConnection: {
          provider: 'google',
          connectedAt: NOW,
          lastSyncedAt: null,
          accessTokenEnc: 'x',
        },
      }).success,
    ).toBe(false);
    expect(dataExportFileSchema.safeParse({ ...file, pushTokens: [] }).success).toBe(false);
  });

  it('has no property that could carry a secret, a push token or a body photo', () => {
    const keys = [...collectSchemaKeys(dataExportFileSchema)].map((key) => key.toLowerCase());
    const forbidden = ['hash', 'secret', 'password', 'token', 'enc', 'ip', 'useragent', 'photo'];
    const hits = keys.filter((key) =>
      forbidden.some((word) =>
        word === 'ip' || word === 'enc' ? key === word : key.includes(word),
      ),
    );
    expect(hits).toEqual([]);
  });
});
