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
  outfitRecommendDataSchema,
  outfitRecommendResultSchema,
} from '../src/contracts';

export interface ContractSchemaDocument {
  contractVersion: string;
  schemas: Record<string, object>;
}

function stringEnumSchema(values: readonly string[]): object {
  return { type: 'string', enum: [...values] };
}

export function buildContractSchemaDocument(): ContractSchemaDocument {
  return {
    contractVersion: CONTRACT_VERSION,
    schemas: {
      jobEnvelope: zodToJsonSchema(jobEnvelopeSchema),
      resultEnvelope: zodToJsonSchema(resultEnvelopeSchema),
      wsJobCompleted: zodToJsonSchema(wsJobCompletedSchema),
      garmentProcessData: zodToJsonSchema(garmentProcessDataSchema),
      garmentProcessResult: zodToJsonSchema(garmentProcessResultSchema),
      garmentGenerate3dData: zodToJsonSchema(garmentGenerate3dDataSchema),
      garmentGenerate3dResult: zodToJsonSchema(garmentGenerate3dResultSchema),
      bodyMeasureData: zodToJsonSchema(bodyMeasureDataSchema),
      bodyMeasureResult: zodToJsonSchema(bodyMeasureResultSchema),
      avatarGenerateData: zodToJsonSchema(avatarGenerateDataSchema),
      avatarGenerateResult: zodToJsonSchema(avatarGenerateResultSchema),
      outfitRecommendData: zodToJsonSchema(outfitRecommendDataSchema),
      outfitRecommendResult: zodToJsonSchema(outfitRecommendResultSchema),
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
