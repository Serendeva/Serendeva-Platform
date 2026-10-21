import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  CONTRACT_VERSION,
  JOB_TYPES,
  QUEUE_NAMES,
  WS_EVENTS,
  WORKER_ERROR_CODES,
  jobEnvelopeSchema,
  resultEnvelopeSchema,
  wsJobCompletedSchema,
  garmentProcessDataSchema,
  garmentProcessResultSchema,
  garmentGenerate3dDataSchema,
  garmentGenerate3dResultSchema,
  bodyMeasureDataSchema,
  bodyMeasureResultSchema,
  avatarGenerateDataSchema,
  avatarGenerateResultSchema,
  avatarRenderTryOnDataSchema,
  avatarRenderTryOnResultSchema,
  outfitRecommendDataSchema,
  outfitRecommendResultSchema,
  catalogProcessDataSchema,
  catalogProcessResultSchema,
} from '../src/contracts';

export interface ContractSchemaDocument {
  contractVersion: string;
  schemas: Record<string, object>;
}

function stringEnumSchema(values: readonly string[]): object {
  return { type: 'string', enum: [...values] };
}

/**
 * `z.object()` defaults to Zod's "strip" mode, which silently discards unknown
 * keys rather than rejecting them. zod-to-json-schema's default output sets
 * `additionalProperties: false`, which is stricter than that — a schema-
 * validating consumer would reject additive fields Zod itself allows through.
 * Setting `rejectedAdditionalProperties: undefined` omits the keyword
 * entirely so the generated schema stays faithful to the Zod source.
 */
const JSON_SCHEMA_OPTIONS = { rejectedAdditionalProperties: undefined } as const;

export function buildContractSchemaDocument(): ContractSchemaDocument {
  return {
    contractVersion: CONTRACT_VERSION,
    schemas: {
      jobEnvelope: zodToJsonSchema(jobEnvelopeSchema, JSON_SCHEMA_OPTIONS),
      resultEnvelope: zodToJsonSchema(resultEnvelopeSchema, JSON_SCHEMA_OPTIONS),
      wsJobCompleted: zodToJsonSchema(wsJobCompletedSchema, JSON_SCHEMA_OPTIONS),
      garmentProcessData: zodToJsonSchema(garmentProcessDataSchema, JSON_SCHEMA_OPTIONS),
      garmentProcessResult: zodToJsonSchema(garmentProcessResultSchema, JSON_SCHEMA_OPTIONS),
      garmentGenerate3dData: zodToJsonSchema(garmentGenerate3dDataSchema, JSON_SCHEMA_OPTIONS),
      garmentGenerate3dResult: zodToJsonSchema(garmentGenerate3dResultSchema, JSON_SCHEMA_OPTIONS),
      bodyMeasureData: zodToJsonSchema(bodyMeasureDataSchema, JSON_SCHEMA_OPTIONS),
      bodyMeasureResult: zodToJsonSchema(bodyMeasureResultSchema, JSON_SCHEMA_OPTIONS),
      avatarGenerateData: zodToJsonSchema(avatarGenerateDataSchema, JSON_SCHEMA_OPTIONS),
      avatarGenerateResult: zodToJsonSchema(avatarGenerateResultSchema, JSON_SCHEMA_OPTIONS),
      avatarRenderTryOnData: zodToJsonSchema(avatarRenderTryOnDataSchema, JSON_SCHEMA_OPTIONS),
      avatarRenderTryOnResult: zodToJsonSchema(avatarRenderTryOnResultSchema, JSON_SCHEMA_OPTIONS),
      outfitRecommendData: zodToJsonSchema(outfitRecommendDataSchema, JSON_SCHEMA_OPTIONS),
      outfitRecommendResult: zodToJsonSchema(outfitRecommendResultSchema, JSON_SCHEMA_OPTIONS),
      catalogProcessData: zodToJsonSchema(catalogProcessDataSchema, JSON_SCHEMA_OPTIONS),
      catalogProcessResult: zodToJsonSchema(catalogProcessResultSchema, JSON_SCHEMA_OPTIONS),
      jobTypes: stringEnumSchema(Object.values(JOB_TYPES)),
      queueNames: stringEnumSchema(Object.values(QUEUE_NAMES)),
      wsEvents: stringEnumSchema(Object.values(WS_EVENTS)),
      workerErrorCodes: stringEnumSchema(WORKER_ERROR_CODES),
    },
  };
}

async function main(): Promise<void> {
  const doc = buildContractSchemaDocument();
  const outPath = join(__dirname, '..', 'schema', 'contracts.schema.json');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf-8');
  // eslint-disable-next-line no-console
  console.log(`Wrote ${outPath}`);
}

if (require.main === module) {
  void main();
}
