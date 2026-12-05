import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

export class VendorNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'VENDOR_NOT_FOUND';

  constructor() {
    super('No vendor is linked to this account.');
  }
}

/** The account already belongs to a vendor, or is not a plain consumer account that could become one. */
export class VendorAlreadyRegisteredException extends ConflictException implements HasErrorCode {
  readonly code = 'VENDOR_ALREADY_REGISTERED';

  constructor() {
    super('This account cannot register a vendor: it already belongs to one or is not a consumer.');
  }
}

/** A deactivated vendor keeps its profile but may not mint credentials. */
export class VendorInactiveException extends ForbiddenException implements HasErrorCode {
  readonly code = 'VENDOR_INACTIVE';

  constructor() {
    super('This vendor is deactivated.');
  }
}
