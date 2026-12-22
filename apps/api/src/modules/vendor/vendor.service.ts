import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ROLES, type RegisterVendorInput, type VendorApiKeyCreated } from '@serendeva/types';
import { isUniqueViolation } from '../../infrastructure/database/prisma-errors';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { UserNotFoundException } from '../user/exceptions/user.exceptions';
import { VENDOR_SELECT, type VendorRow } from './dto/vendor-response.dto';
import {
  VendorAlreadyRegisteredException,
  VendorInactiveException,
  VendorNotFoundException,
} from './exceptions/vendor.exceptions';
import { generateVendorApiKey } from './vendor-api-key';
import { slugifyVendorName } from './vendor-slug';

/** Tries to take the plain slug first, then a random suffix; a clash on the last try is a real error. */
const SLUG_ATTEMPTS = 5;

@Injectable()
export class VendorService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Turns a consumer account into the admin of a new vendor. One transaction: the vendor, the membership
   * and the role change land together or not at all. The role is read from the row on every request
   * (JwtStrategy), so the new role applies to the caller's next call without a new token.
   */
  async register(userId: string, input: RegisterVendorInput): Promise<VendorRow> {
    const baseSlug = slugifyVendorName(input.name);
    for (let attempt = 1; ; attempt += 1) {
      const slug = attempt === 1 ? baseSlug : `${baseSlug}-${randomBytes(3).toString('hex')}`;
      try {
        return await this.createVendorFor(userId, input, slug);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Two inserts can clash: the slug (another vendor took it a moment ago) or the membership (this
        // account registered in parallel). The second is final; the first is worth another slug.
        if (await this.hasMembership(userId)) throw new VendorAlreadyRegisteredException();
        if (attempt >= SLUG_ATTEMPTS) throw error;
      }
    }
  }

  async getMine(userId: string): Promise<VendorRow> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendor: { select: VENDOR_SELECT } },
    });
    if (!membership) throw new VendorNotFoundException();
    return membership.vendor;
  }

  /**
   * Mints the vendor's API key and replaces the previous one (the schema holds one key per vendor), so an
   * old key stops working at once. Only the hash is stored: the plaintext is in this return value and
   * nowhere else, so it cannot be shown again.
   */
  async createApiKey(userId: string): Promise<VendorApiKeyCreated> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendorId: true, vendor: { select: { isActive: true } } },
    });
    if (!membership) throw new VendorNotFoundException();
    if (!membership.vendor.isActive) throw new VendorInactiveException();

    const { apiKey, apiKeyHash } = generateVendorApiKey();
    const createdAt = new Date();
    await this.prisma.vendor.update({
      where: { id: membership.vendorId },
      data: { apiKeyHash, apiKeyCreatedAt: createdAt },
      select: { id: true },
    });
    return { apiKey, createdAt: createdAt.toISOString() };
  }

  /**
   * Removes the vendor's API key (BL-141): it stops working at once. Idempotent. Allowed for a
   * deactivated vendor too, so a leaked key can always be stopped.
   */
  async revokeApiKey(userId: string): Promise<void> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { vendorId: true },
    });
    if (!membership) throw new VendorNotFoundException();

    await this.prisma.vendor.update({
      where: { id: membership.vendorId },
      data: { apiKeyHash: null, apiKeyCreatedAt: null },
      select: { id: true },
    });
  }

  private async hasMembership(userId: string): Promise<boolean> {
    const membership = await this.prisma.vendorMember.findUnique({
      where: { userId },
      select: { id: true },
    });
    return membership !== null;
  }

  private createVendorFor(
    userId: string,
    input: RegisterVendorInput,
    slug: string,
  ): Promise<VendorRow> {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true, vendorMembership: { select: { id: true } } },
      });
      if (!user) throw new UserNotFoundException();
      if (user.vendorMembership !== null || user.role !== ROLES.CONSUMER) {
        throw new VendorAlreadyRegisteredException();
      }

      const vendor = await tx.vendor.create({
        data: {
          name: input.name,
          slug,
          contactEmail: input.contactEmail,
          websiteUrl: input.websiteUrl ?? null,
          members: { create: { userId, role: ROLES.VENDOR_ADMIN } },
        },
        select: VENDOR_SELECT,
      });
      await tx.user.update({
        where: { id: userId },
        data: { role: ROLES.VENDOR_ADMIN },
        select: { id: true },
      });
      return vendor;
    });
  }
}
