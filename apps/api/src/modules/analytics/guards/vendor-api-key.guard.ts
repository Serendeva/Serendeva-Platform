import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { VendorInactiveException } from '../../vendor/exceptions/vendor.exceptions';
import { hashVendorApiKey, isWellFormedVendorApiKey } from '../../vendor/vendor-api-key';
import { InvalidApiKeyException } from '../exceptions/analytics.exceptions';

export const VENDOR_API_KEY_HEADER = 'x-api-key';

/** The request after `VendorApiKeyGuard`: the vendor the key belongs to. */
export type VendorApiKeyRequest = Request & { vendorId?: string };

/**
 * Opens a route to the vendor that holds a valid API key (`X-Api-Key`). The key is found by its hash (the
 * column is unique), so a revoked key, which has no hash any more, stops working at once. A key that exists
 * but belongs to a deactivated vendor is refused with `VENDOR_INACTIVE`: only its holder sees that answer.
 */
@Injectable()
export class VendorApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<VendorApiKeyRequest>();
    const header = request.headers[VENDOR_API_KEY_HEADER];
    if (typeof header !== 'string' || !isWellFormedVendorApiKey(header)) {
      throw new InvalidApiKeyException();
    }

    const vendor = await this.prisma.vendor.findUnique({
      where: { apiKeyHash: hashVendorApiKey(header) },
      select: { id: true, isActive: true },
    });
    if (!vendor) throw new InvalidApiKeyException();
    if (!vendor.isActive) throw new VendorInactiveException();

    request.vendorId = vendor.id;
    return true;
  }
}
