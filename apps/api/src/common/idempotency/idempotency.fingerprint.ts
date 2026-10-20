import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';

const KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;

/** Reads the `Idempotency-Key` header: absent means "not requested", present must be well formed. */
export function parseIdempotencyKey(header: string | string[] | undefined): string | undefined {
  if (header === undefined) return undefined;
  if (typeof header !== 'string' || !KEY_PATTERN.test(header)) {
    throw new BadRequestException(
      'Idempotency-Key must be 8-128 characters: letters, digits, "_", ".", ":" or "-".',
    );
  }
  return header;
}

/** JSON with object keys sorted at every depth, so the same data always serialises the same way. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  });
}

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

export interface UploadedFile {
  readonly field: string;
  readonly buffer: Buffer;
}

/**
 * Identifies "the same request": method, url (with query), body and every uploaded file (its form
 * field name and the hash of its bytes). Files are hashed first so large photos never sit in the
 * serialised string; the field name is included because a photo sent as `sidePhoto` is not the
 * same request as the same photo sent as `frontPhoto`.
 */
export function fingerprintRequest(input: {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  readonly files: readonly UploadedFile[];
}): string {
  return sha256(
    canonicalJson({
      m: input.method,
      u: input.url,
      b: input.body,
      f: input.files.map((file) => [file.field, sha256(file.buffer)]),
    }),
  );
}

type UploadLike = { readonly fieldname?: unknown; readonly buffer: Buffer };

function isUpload(value: unknown): value is UploadLike {
  return (
    typeof value === 'object' && value !== null && Buffer.isBuffer((value as UploadLike).buffer)
  );
}

function toUploaded(value: unknown, fallbackField: string): UploadedFile[] {
  if (!isUpload(value)) return [];
  const field = typeof value.fieldname === 'string' ? value.fieldname : fallbackField;
  return [{ field, buffer: value.buffer }];
}

/** Uploaded files from multer's `file` / `files` (array or field map) in a stable order. */
export function collectUploadedFiles(req: { file?: unknown; files?: unknown }): UploadedFile[] {
  const uploads: UploadedFile[] = [];
  if (req.file !== undefined) uploads.push(...toUploaded(req.file, ''));
  if (Array.isArray(req.files)) {
    for (const file of req.files as unknown[]) uploads.push(...toUploaded(file, ''));
  } else if (typeof req.files === 'object' && req.files !== null) {
    for (const field of Object.keys(req.files).sort()) {
      const group: unknown = (req.files as Record<string, unknown>)[field];
      if (Array.isArray(group)) {
        for (const file of group as unknown[]) uploads.push(...toUploaded(file, field));
      }
    }
  }
  return uploads;
}
