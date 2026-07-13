import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Cloudflare R2 (S3-compatible) abstraction.
 *
 * Placeholder: the DB stores object KEYS (never URLs); signed GET URLs (1h) are
 * minted at read time; the DB record is created BEFORE the object is uploaded
 * (DATA_LIFECYCLE.md §2, §5). Full implementation (@aws-sdk/client-s3 + sharp
 * re-encode) lands with the upload pipeline in Phase 1.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly bucket: string;

  constructor(config: ConfigService) {
    this.bucket = config.get<string>('storage.bucket') ?? '';
  }

  isConfigured(): boolean {
    return this.bucket.length > 0;
  }

  getSignedUrl(_key: string): Promise<string> {
    throw new Error('StorageService.getSignedUrl not implemented yet (Phase 1 — storage module)');
  }
}
