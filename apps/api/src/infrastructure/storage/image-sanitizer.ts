import { fromBuffer as fileTypeFromBuffer } from 'file-type';
import sharp, { type Metadata } from 'sharp';
import { FileTooLargeException, InvalidFileTypeException } from './storage.exceptions';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MIN_DIMENSION_PX = 300;
const MAX_DIMENSION_PX = 8192;
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'] as const;

export type SanitizedFormat = (typeof ALLOWED_FORMATS)[number];

function isAllowedFormat(format: string): format is SanitizedFormat {
  return (ALLOWED_FORMATS as readonly string[]).includes(format);
}

/** Sniffs real magic bytes (never trusts extension/Content-Type) and enforces max size. */
export async function validateUpload(file: Express.Multer.File): Promise<SanitizedFormat> {
  if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new FileTooLargeException();
  }

  const detected = await fileTypeFromBuffer(file.buffer);
  // Derive the format from the MIME type, not `detected.ext`: `file-type` reports
  // `ext: 'jpg'` but `mime: 'image/jpeg'` for JPEGs, while ALLOWED_FORMATS/sharp's
  // encoder methods both use 'jpeg' -- using `.ext` directly would silently reject
  // every real JPEG upload.
  const format = detected?.mime.split('/')[1];
  if (!format || !isAllowedFormat(format)) {
    throw new InvalidFileTypeException('unrecognized or unsupported image format');
  }

  return format;
}

/**
 * Re-encodes in the same detected format (never a forced conversion), which strips
 * EXIF/GPS/XMP as a side effect of not calling `.withMetadata()`. `limitInputPixels`
 * rejects decompression-bomb-shaped inputs before a full pixel decode; `animated: true`
 * is required for sharp/libvips to report `pages` on multi-frame WebP/APNG at all.
 */
export async function sanitizeImage(buffer: Buffer, format: SanitizedFormat): Promise<Buffer> {
  const image = sharp(buffer, {
    limitInputPixels: MAX_DIMENSION_PX * MAX_DIMENSION_PX,
    animated: true,
  });

  let metadata: Metadata;
  try {
    metadata = await image.metadata();
  } catch {
    throw new InvalidFileTypeException('could not decode image data');
  }

  if ((metadata.pages ?? 1) > 1) {
    throw new InvalidFileTypeException('animated images are not allowed');
  }

  const { width, height } = metadata;
  if (
    !width ||
    !height ||
    width < MIN_DIMENSION_PX ||
    width > MAX_DIMENSION_PX ||
    height < MIN_DIMENSION_PX ||
    height > MAX_DIMENSION_PX
  ) {
    throw new InvalidFileTypeException(
      `dimensions must be between ${MIN_DIMENSION_PX} and ${MAX_DIMENSION_PX}px per side`,
    );
  }

  const oriented = image.rotate();
  try {
    switch (format) {
      case 'jpeg':
        return await oriented.jpeg().toBuffer();
      case 'png':
        return await oriented.png().toBuffer();
      case 'webp':
        return await oriented.webp().toBuffer();
    }
  } catch {
    throw new InvalidFileTypeException('could not re-encode image data');
  }
}
