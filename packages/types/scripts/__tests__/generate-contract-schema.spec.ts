import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as contracts from '../../src/contracts';
import { buildContractSchemaDocument } from '../generate-contract-schema';

const HAND_BUILT_ENUM_KEYS = ['jobTypes', 'queueNames', 'wsEvents', 'workerErrorCodes'];

describe('buildContractSchemaDocument', () => {
  const doc = buildContractSchemaDocument();

  it('carries the current contract version', () => {
    expect(doc.contractVersion).toBe('2.0.0');
  });

  it('exports the nonblank traceId constraints for job envelopes', () => {
    const envelope = doc.schemas.jobEnvelope as {
      properties: { traceId: { type: string; minLength?: number; pattern?: string } };
    };
    expect(envelope.properties.traceId).toMatchObject({
      type: 'string',
      minLength: 1,
      pattern: '\\S',
    });
  });

  it('every zod-derived schema is a structurally valid draft-07 JSON Schema', () => {
    const ajv = new Ajv({ strict: false });
    for (const [key, schema] of Object.entries(doc.schemas)) {
      if (HAND_BUILT_ENUM_KEYS.includes(key)) continue;
      expect(ajv.validateSchema(schema), `schema "${key}" failed meta-schema validation`).toBe(
        true,
      );
    }
  });

  it('every hand-built enum schema is a non-empty string enum', () => {
    for (const key of HAND_BUILT_ENUM_KEYS) {
      const schema = doc.schemas[key] as { type: string; enum: unknown[] };
      expect(schema.type).toBe('string');
      expect(Array.isArray(schema.enum)).toBe(true);
      expect(schema.enum.length).toBeGreaterThan(0);
    }
  });

  it('is deterministic across calls (no timestamps or random ids)', () => {
    const first = JSON.stringify(buildContractSchemaDocument());
    const second = JSON.stringify(buildContractSchemaDocument());
    expect(first).toBe(second);
  });

  it('registers every *Schema export from contracts.ts in the generated document', () => {
    // Guards against the exact failure class Task 1 found retroactively: a new
    // `*Schema` export added to contracts.ts that never gets wired into the
    // hand-maintained `schemas` map in buildContractSchemaDocument(). This is
    // one-directional (contracts.ts -> generated doc) — the 4 hand-built enum
    // keys have no `*Schema` export to match against and are naturally exempt.
    const zodSchemaExportNames = Object.entries(contracts)
      .filter(([name, value]) => name.endsWith('Schema') && value instanceof z.ZodType)
      .map(([name]) => name);

    // Sanity check: pin the exact count so the filter under-matching (e.g. a
    // zod version/import-path mismatch making `instanceof z.ZodType` silently
    // miss exports) fails loudly instead of degrading to a smaller, still-
    // "passing" set. Bump this alongside adding a new `*Schema` export.
    expect(zodSchemaExportNames).toHaveLength(17);

    const expectedKeys = zodSchemaExportNames.map((name) => name.replace(/Schema$/, ''));
    const registeredKeys = Object.keys(doc.schemas);

    const missing = expectedKeys.filter((key) => !registeredKeys.includes(key));
    expect(
      missing,
      `contracts.ts exports *Schema for these keys, missing from doc.schemas`,
    ).toEqual([]);
  });
});
