import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class OutfitNotReadyException extends ConflictException implements HasErrorCode {
  readonly code = 'OUTFIT_NOT_READY';

  constructor() {
    super('None of the outfit items can be rendered yet.');
  }
}

/** The avatar exists but cannot be rendered: still generating, failed, or without a 3D model. */
export class AvatarNotReadyException extends ConflictException implements HasErrorCode {
  readonly code = 'AVATAR_NOT_READY';

  constructor(status: string | null) {
    super(
      status === null
        ? 'Avatar has no 3D model yet.'
        : `Avatar is not ready for try-on (status: ${status}).`,
    );
  }
}

/** Try-on is switched off (`TRY_ON_ENABLED`): no worker renders it yet. Raised before anything is created. */
export class TryOnUnavailableException extends ServiceUnavailableException implements HasErrorCode {
  readonly code = 'TRY_ON_UNAVAILABLE';

  constructor() {
    super('Try-on pictures are not available yet.');
  }
}
