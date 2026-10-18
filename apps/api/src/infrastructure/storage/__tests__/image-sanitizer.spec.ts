import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { sanitizeImage, validateUpload } from '../image-sanitizer';
import { FileTooLargeException, InvalidFileTypeException } from '../storage.exceptions';

function makeMulterFile(buffer: Buffer, originalname = 'upload.jpg'): Express.Multer.File {
  return {
    fieldname: 'image',
    originalname,
    encoding: '7bit',
    mimetype: 'image/jpeg',
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;
}

async function makeValidJpeg(width = 400, height = 400): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .jpeg()
    .toBuffer();
}

describe('validateUpload', () => {
  it('should return the detected format for a valid JPEG', async () => {
    const file = makeMulterFile(await makeValidJpeg());
    await expect(validateUpload(file)).resolves.toBe('jpeg');
  });

  it('reports an oversize file as 413 FILE_TOO_LARGE, the same as the upload middleware does', () => {
    const error = new FileTooLargeException();
    expect(error.getStatus()).toBe(413);
    expect(error.code).toBe('FILE_TOO_LARGE');
  });

  it('should throw FileTooLargeException for a buffer over 10MB', async () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    await expect(validateUpload(makeMulterFile(oversized))).rejects.toThrow(FileTooLargeException);
  });

  it('should throw InvalidFileTypeException when magic bytes are not a supported image, regardless of extension', async () => {
    const notAnImage = Buffer.from('this is plain text pretending to be a jpeg'.repeat(20));
    await expect(validateUpload(makeMulterFile(notAnImage))).rejects.toThrow(
      InvalidFileTypeException,
    );
  });

  it('should throw InvalidFileTypeException for an empty buffer', async () => {
    await expect(validateUpload(makeMulterFile(Buffer.alloc(0)))).rejects.toThrow(
      InvalidFileTypeException,
    );
  });
});

describe('sanitizeImage', () => {
  it('should re-encode a valid JPEG and strip its EXIF metadata', async () => {
    const withExif = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 10, g: 200, b: 10 } },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'should-be-stripped' } } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const sanitized = await sanitizeImage(withExif, 'jpeg');

    expect((await sharp(sanitized).metadata()).exif).toBeUndefined();
    expect((await sharp(sanitized).metadata()).format).toBe('jpeg');
  });

  it('should reject an image narrower than 300px on any side', async () => {
    const tooSmall = await makeValidJpeg(200, 400);
    await expect(sanitizeImage(tooSmall, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject an image wider than 8192px on any side', async () => {
    // A thin strip keeps this fast/cheap to generate while still crossing the per-side bound.
    const tooWide = await makeValidJpeg(8193, 50);
    await expect(sanitizeImage(tooWide, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject a decompression-bomb-shaped image (huge declared pixel area)', async () => {
    // Both sides (8100, 8300) stay under the 8192px per-side cap, so only the pixel-area
    // guard (limitInputPixels = 8192*8192 = 67,108,864 px) can reject this — 8100*8300 =
    // 67,230,000 px crosses it. This is what proves limitInputPixels is doing the work,
    // as opposed to a fixture that also independently trips the per-side dimension check.
    const bomb = await sharp({
      create: { width: 8100, height: 8300, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    await expect(sanitizeImage(bomb, 'png')).rejects.toThrow(InvalidFileTypeException);
  }, 15000);

  it('should reject an animated WebP', async () => {
    // Frames must differ: sharp/libwebp dedupes identical adjacent frames, which would
    // silently collapse the output back down to a single-frame (non-animated) WebP.
    // Dimensions (400x400) are kept above MIN_DIMENSION_PX so this test independently
    // proves the animated-frame rejection, rather than incidentally passing because the
    // dimension check happens to run first.
    const frame1 = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 50, g: 50, b: 200 } },
    })
      .png()
      .toBuffer();
    const frame2 = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .png()
      .toBuffer();
    const animated = await sharp([frame1, frame2], { join: { animated: true } })
      .webp()
      .toBuffer();
    expect((await sharp(animated, { animated: true }).metadata()).pages).toBe(2);

    await expect(sanitizeImage(animated, 'webp')).rejects.toThrow(InvalidFileTypeException);
  });

  it('should reject a buffer whose magic bytes matched but body is corrupted', async () => {
    const valid = await makeValidJpeg();
    const corrupted = valid.subarray(0, valid.length - 100); // truncate past the header
    await expect(sanitizeImage(corrupted, 'jpeg')).rejects.toThrow(InvalidFileTypeException);
  });
});
