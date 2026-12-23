import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dataExportFileSchema } from '@serendeva/types';
import { DATA_EXPORT_MAX_ROWS_PER_SECTION, DATA_EXPORT_PAGE_SIZE } from '../data-export.constants';
import { DataExportAssembler } from '../data-export.assembler';

const T = new Date('2026-10-01T10:00:00.000Z');
const NOW = new Date('2026-10-23T08:00:00.000Z');

const userRow = {
  id: 'usr_1',
  email: 'ada@example.test',
  firstName: 'Ada',
  lastName: 'Lovelace',
  role: 'CONSUMER',
  skinTone: '#C68642',
  isVerified: true,
  createdAt: T,
  lastLoginAt: T,
  bodyDataConsentAt: T,
  oauthAccounts: [{ provider: 'google', createdAt: T }],
};
const garmentRow = (id: string): Record<string, unknown> => ({
  id,
  status: 'READY',
  name: 'Oxford',
  category: 'TOP',
  style: 'CASUAL',
  season: ['SUMMER'],
  primaryColor: '#112233',
  secondaryColor: null,
  colorPalette: ['#112233'],
  brand: null,
  fabric: 'cotton',
  tags: ['shirt'],
  originalImageKey: `users/usr_1/garments/${id}/original.jpg`,
  processedImageKey: null,
  thumbnailKey: null,
  wearCount: 2,
  lastWornAt: T,
  isFavorite: true,
  createdAt: T,
  metadata: { lengthCm: 70, widthCm: 50, sleeveLenCm: null, sizeLabel: 'M' },
  asset3D: null,
});

/** Every key and nested key of the `select`/`include` objects the assembler sent to Prisma. */
function namesIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value !== 'object' || value === null) return out;
  for (const [key, inner] of Object.entries(value)) {
    out.add(key);
    namesIn(inner, out);
  }
  return out;
}

describe('DataExportAssembler', () => {
  const m = {
    user: { findUnique: vi.fn() },
    bodyMetrics: { findUnique: vi.fn() },
    avatar: { findUnique: vi.fn() },
    calendarConnection: { findUnique: vi.fn() },
    userPreference: { findMany: vi.fn() },
    garment: { findMany: vi.fn() },
    outfit: { findMany: vi.fn() },
    outfitHistory: { findMany: vi.fn() },
    outfitSchedule: { findMany: vi.fn() },
    calendarEvent: { findMany: vi.fn() },
    authEvent: { findMany: vi.fn() },
    suspensionEvent: { findMany: vi.fn() },
    processingJob: { findMany: vi.fn() },
  };
  let assembler: DataExportAssembler;

  beforeEach(() => {
    vi.resetAllMocks();
    m.user.findUnique.mockResolvedValue(userRow);
    for (const delegate of [m.bodyMetrics, m.avatar, m.calendarConnection]) {
      delegate.findUnique.mockResolvedValue(null);
    }
    for (const delegate of [
      m.userPreference,
      m.garment,
      m.outfit,
      m.outfitHistory,
      m.outfitSchedule,
      m.calendarEvent,
      m.authEvent,
      m.suspensionEvent,
      m.processingJob,
    ]) {
      delegate.findMany.mockResolvedValue([]);
    }
    assembler = new DataExportAssembler(m as never);
  });

  it('builds a versioned file that passes its own strict schema', async () => {
    const { json } = await assembler.assemble('usr_1', NOW);
    const file = dataExportFileSchema.parse(JSON.parse(json));

    expect(file).toMatchObject({
      exportVersion: 1,
      generatedAt: NOW.toISOString(),
      truncated: [],
      user: { id: 'usr_1', email: 'ada@example.test', linkedAccounts: [{ provider: 'google' }] },
      consents: { bodyData: { granted: true, grantedAt: T.toISOString() } },
      bodyMetrics: null,
      garments: [],
    });
  });

  it('flattens a garment with its measurements, and lists images as keys', async () => {
    m.garment.findMany.mockResolvedValueOnce([garmentRow('g1')]);

    const file = dataExportFileSchema.parse(
      JSON.parse((await assembler.assemble('usr_1', NOW)).json),
    );

    expect(file.garments[0]).toMatchObject({
      id: 'g1',
      wearCount: 2,
      originalImageKey: 'users/usr_1/garments/g1/original.jpg',
      measurements: { sizeLabel: 'M' },
      model3d: null,
    });
    expect(JSON.stringify(file)).not.toMatch(/https?:\/\//);
  });

  it('only ever asks the database for the caller rows and for named fields', async () => {
    await assembler.assemble('usr_1', NOW);

    const calls = [
      m.user.findUnique,
      m.bodyMetrics.findUnique,
      m.avatar.findUnique,
      m.calendarConnection.findUnique,
      m.userPreference.findMany,
      m.garment.findMany,
      m.outfit.findMany,
      m.outfitHistory.findMany,
      m.outfitSchedule.findMany,
      m.calendarEvent.findMany,
      m.authEvent.findMany,
      m.suspensionEvent.findMany,
      m.processingJob.findMany,
    ].flatMap((fn) => fn.mock.calls.map((call) => call[0] as Record<string, unknown>));
    expect(calls).toHaveLength(13);
    for (const query of calls) {
      expect(query.select, 'no query may fetch whole rows').toBeDefined();
      const where = query.where as Record<string, unknown>;
      expect(where.userId ?? where.id).toBe('usr_1');
    }
    const asked = namesIn(calls.map((query) => query.select));
    for (const secret of [
      'passwordHash',
      'tokenHash',
      'token',
      'accessTokenEnc',
      'refreshTokenEnc',
      'ip',
      'userAgent',
      'payload',
      'result',
      'purgeStartedAt',
      'deletionRequestedAt',
    ]) {
      expect(asked.has(secret), `selects ${secret}`).toBe(false);
    }
  });

  it('keeps no IP or user agent on an auth event, only its type and times', async () => {
    m.authEvent.findMany.mockResolvedValueOnce([
      { id: 'a1', type: 'PASSWORD_RESET', requestedAt: T, consumedAt: null },
    ]);

    const file = dataExportFileSchema.parse(
      JSON.parse((await assembler.assemble('usr_1', NOW)).json),
    );

    expect(file.authEvents).toEqual([
      { type: 'PASSWORD_RESET', requestedAt: T.toISOString(), consumedAt: null },
    ]);
  });

  it('gives the owner their suspension history, without the operator who acted (#315)', async () => {
    m.suspensionEvent.findMany.mockResolvedValueOnce([
      { id: 's1', action: 'SUSPENDED', reason: 'Spam', createdAt: T },
    ]);

    const file = dataExportFileSchema.parse(
      JSON.parse((await assembler.assemble('usr_1', NOW)).json),
    );

    expect(file.suspensionEvents).toEqual([
      { action: 'SUSPENDED', reason: 'Spam', createdAt: T.toISOString() },
    ]);
    const query = m.suspensionEvent.findMany.mock.calls[0]?.[0] as { select: object };
    expect(query.select).not.toHaveProperty('actor');
  });

  it('reads a long section page by page, continuing after the last id it saw', async () => {
    const page = Array.from({ length: DATA_EXPORT_PAGE_SIZE }, (_, i) => garmentRow(`g${i}`));
    m.garment.findMany.mockResolvedValueOnce(page).mockResolvedValueOnce([garmentRow('last')]);

    const file = dataExportFileSchema.parse(
      JSON.parse((await assembler.assemble('usr_1', NOW)).json),
    );

    expect(file.garments).toHaveLength(DATA_EXPORT_PAGE_SIZE + 1);
    expect(m.garment.findMany).toHaveBeenCalledTimes(2);
    const [first, second] = m.garment.findMany.mock.calls.map(
      (call) => call[0] as Record<string, unknown>,
    );
    expect(first).toMatchObject({ take: DATA_EXPORT_PAGE_SIZE });
    expect(first).not.toHaveProperty('cursor');
    expect(second).toMatchObject({
      take: DATA_EXPORT_PAGE_SIZE,
      cursor: { id: `g${DATA_EXPORT_PAGE_SIZE - 1}` },
      skip: 1,
    });
  });

  it('stops at the row cap and says which section was cut', async () => {
    const full = Array.from({ length: DATA_EXPORT_PAGE_SIZE }, (_, i) => garmentRow(`g${i}`));
    m.garment.findMany.mockResolvedValue(full);

    const file = dataExportFileSchema.parse(
      JSON.parse((await assembler.assemble('usr_1', NOW)).json),
    );

    expect(file.garments).toHaveLength(DATA_EXPORT_MAX_ROWS_PER_SECTION);
    expect(file.truncated).toEqual(['garments']);
    expect(m.garment.findMany).toHaveBeenCalledTimes(
      DATA_EXPORT_MAX_ROWS_PER_SECTION / DATA_EXPORT_PAGE_SIZE,
    );
  });

  it('refuses to write a file when a query hands back a field the file does not allow', async () => {
    m.user.findUnique.mockResolvedValueOnce({ ...userRow, passwordHash: 'argon2id$SECRET' });

    const outcome = assembler.assemble('usr_1', NOW);

    await expect(outcome).rejects.toThrow(/user/);
    await expect(outcome).rejects.not.toThrow(/SECRET/);
  });

  it('fails when the account is gone', async () => {
    m.user.findUnique.mockResolvedValueOnce(null);
    await expect(assembler.assemble('usr_1', NOW)).rejects.toThrow('not found');
  });
});
