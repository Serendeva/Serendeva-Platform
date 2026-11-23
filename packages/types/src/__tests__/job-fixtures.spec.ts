import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CONTRACT_VERSION, JOB_TYPES, garmentProcessDataSchema, jobEnvelopeSchema } from '../index';
import { describe, expect, it } from 'vitest';

const JOB_FIXTURES = [
  {
    jobType: JOB_TYPES.GARMENT_PROCESS,
    fileName: 'garment-process.json',
    dataSchema: garmentProcessDataSchema,
  },
] as const;

describe('captured AI job fixtures', () => {
  it.each(JOB_FIXTURES)('$jobType validates envelope and inner data', async (fixtureSpec) => {
    const fixturePath = resolve(process.cwd(), 'fixtures/jobs', fixtureSpec.fileName);
    const fixtureText = await readFile(fixturePath, 'utf8');
    const fixture: unknown = JSON.parse(fixtureText);
    const envelope = jobEnvelopeSchema.parse(fixture);
    fixtureSpec.dataSchema.parse(envelope.data);

    expect(envelope.contractVersion).toBe(CONTRACT_VERSION);
    expect(envelope.enqueuedAt).toBe('2026-01-01T00:00:00.000Z');
  });
});
