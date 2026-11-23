import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  avatarGenerateDataSchema,
  avatarRenderTryOnDataSchema,
  bodyMeasureDataSchema,
  garmentProcessDataSchema,
  jobEnvelopeSchema,
  outfitRecommendDataSchema,
} from '../index';
import { describe, expect, it } from 'vitest';

const JOB_FIXTURES = [
  {
    jobType: JOB_TYPES.GARMENT_PROCESS,
    fileName: 'garment-process.json',
    dataSchema: garmentProcessDataSchema,
  },
  {
    jobType: JOB_TYPES.AVATAR_GENERATE,
    fileName: 'avatar-generate.json',
    dataSchema: avatarGenerateDataSchema,
  },
  {
    jobType: JOB_TYPES.AVATAR_RENDER_TRY_ON,
    fileName: 'avatar-render-try-on.json',
    dataSchema: avatarRenderTryOnDataSchema,
  },
  {
    jobType: JOB_TYPES.OUTFIT_RECOMMEND,
    fileName: 'outfit-recommend.json',
    dataSchema: outfitRecommendDataSchema,
  },
  {
    jobType: JOB_TYPES.BODY_MEASURE,
    fileName: 'body-measure.json',
    dataSchema: bodyMeasureDataSchema,
  },
] as const;

const CAPTURED_JOB_TYPES = [
  JOB_TYPES.GARMENT_PROCESS,
  JOB_TYPES.AVATAR_GENERATE,
  JOB_TYPES.AVATAR_RENDER_TRY_ON,
  JOB_TYPES.OUTFIT_RECOMMEND,
  JOB_TYPES.BODY_MEASURE,
] as const;

const JOB_TYPES_WITHOUT_VERIFIED_PRODUCERS = [
  JOB_TYPES.GARMENT_GENERATE_3D,
  JOB_TYPES.CATALOG_PROCESS,
] as const;

describe('captured AI job fixtures', () => {
  it('registers exactly the five verified producer captures', () => {
    expect(JOB_FIXTURES.map(({ jobType }) => jobType)).toEqual(CAPTURED_JOB_TYPES);
  });

  it.each(JOB_TYPES_WITHOUT_VERIFIED_PRODUCERS)(
    '%s is excluded from the producer-captured fixture registry',
    (jobType) => {
      expect(JOB_FIXTURES.map(({ jobType: capturedType }) => capturedType)).not.toContain(jobType);
    },
  );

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
