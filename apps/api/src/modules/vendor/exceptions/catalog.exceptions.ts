import { ConflictException, NotFoundException } from '@nestjs/common';
import type { HasErrorCode } from '../../../common/exceptions/has-error-code.interface';

/** Missing, or another vendor's: the two answer the same so ids cannot be probed. */
export class CatalogItemNotFoundException extends NotFoundException implements HasErrorCode {
  readonly code = 'CATALOG_ITEM_NOT_FOUND';

  constructor() {
    super("Catalog item doesn't exist or isn't this vendor's.");
  }
}

/** Another request changed the item while this `PUT` was uploading its photo; nothing was saved. */
export class CatalogItemChangedException extends ConflictException implements HasErrorCode {
  readonly code = 'CATALOG_ITEM_CHANGED';

  constructor() {
    super('The item was changed by another request. Load it again and retry.');
  }
}
