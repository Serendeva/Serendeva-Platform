import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';
import { buildContractSchemaDocument } from '../generate-contract-schema';

const HAND_BUILT_ENUM_KEYS = ['jobTypes', 'queueNames', 'wsEvents', 'workerErrorCodes'];

describe('buildContractSchemaDocument', () => {
  const doc = buildContractSchemaDocument();

  it('carries the current contract version', () => {
    expect(doc.contractVersion).toBe('1.0.0');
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
});
