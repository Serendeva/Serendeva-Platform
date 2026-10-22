import { zodToJsonSchema } from 'zod-to-json-schema';
import type { z } from 'zod';

/** Every property name that appears anywhere in a schema (nested objects, arrays, unions). */
export function collectSchemaKeys(schema: z.ZodTypeAny): Set<string> {
  const keys = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'properties' && typeof value === 'object' && value !== null) {
        for (const name of Object.keys(value)) keys.add(name);
      }
      walk(value);
    }
  };
  // Loosely typed on purpose: inferring zod-to-json-schema's generics over `ZodTypeAny` is too deep for tsc.
  walk((zodToJsonSchema as (input: unknown) => unknown)(schema));
  return keys;
}

/** Consumer-private names that must never appear in a vendor-facing shape (SECURITY.md NFR-14). */
export const FORBIDDEN_VENDOR_KEYS = [
  'userId',
  'user',
  'email',
  'heightCm',
  'chestCm',
  'waistCm',
  'hipsCm',
  'shoulderWidthCm',
  'armLengthCm',
  'inseamCm',
  'neckCircCm',
  'measurements',
  'bodyType',
  'skinTone',
  'bodyPhotoKeys',
] as const;
