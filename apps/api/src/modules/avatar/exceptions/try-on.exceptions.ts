import { ConflictException } from '@nestjs/common';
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
