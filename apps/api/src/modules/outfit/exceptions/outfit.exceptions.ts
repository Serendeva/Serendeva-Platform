import { NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/** Missing and not-owned are indistinguishable on purpose (no resource enumeration). */
export class OutfitNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'OUTFIT_NOT_FOUND';

  constructor() {
    super("Outfit doesn't exist or not owned.");
  }
}
