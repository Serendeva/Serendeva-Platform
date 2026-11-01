import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import type {
  BodyDataConsentResponse,
  Role,
  UpdateProfileInput,
  UserProfileResponse,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { BodyDetectService } from './body-detect/body-detect.service';
import { AccountDeactivatedException, UserNotFoundException } from './exceptions/user.exceptions';

const PROFILE_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  isVerified: true,
  // Read only to tell whether there is a password (toProfile maps it to `hasPassword`); never returned.
  passwordHash: true,
  skinTone: true,
  bodyDataConsentAt: true,
  createdAt: true,
} as const;

type ProfileRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  isVerified: boolean;
  passwordHash: string | null;
  skinTone: string | null;
  bodyDataConsentAt: Date | null;
  createdAt: Date;
};

function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}

function toProfile(row: ProfileRow): UserProfileResponse {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    role: row.role,
    isVerified: row.isVerified,
    hasPassword: row.passwordHash !== null,
    skinTone: row.skinTone,
    bodyDataConsent: row.bodyDataConsentAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bodyDetect: BodyDetectService,
  ) {}

  async getProfile(userId: string): Promise<UserProfileResponse> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_SELECT,
    });
    if (!row) throw new UserNotFoundException();
    return toProfile(row);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<UserProfileResponse> {
    const data: Prisma.UserUpdateInput = {};
    if (input.firstName !== undefined) data.firstName = input.firstName;
    if (input.lastName !== undefined) data.lastName = input.lastName;
    if (input.skinTone !== undefined) data.skinTone = input.skinTone;
    if (Object.keys(data).length === 0) return this.getProfile(userId);

    try {
      const row = await this.prisma.user.update({
        where: { id: userId },
        data,
        select: PROFILE_SELECT,
      });
      return toProfile(row);
    } catch (err) {
      if (isRecordNotFound(err)) throw new UserNotFoundException();
      throw err;
    }
  }

  /**
   * Revoke always writes null. Grant is a conditional write (only while still null), then a re-read
   * reports the stored state -- so concurrent grant/revoke/grant calls can never leave the response
   * disagreeing with the column, and re-granting keeps the original timestamp.
   */
  async setBodyDataConsent(userId: string, granted: boolean): Promise<BodyDataConsentResponse> {
    if (!granted) {
      try {
        await this.prisma.user.update({
          where: { id: userId },
          data: { bodyDataConsentAt: null },
          select: { id: true },
        });
      } catch (err) {
        if (isRecordNotFound(err)) throw new UserNotFoundException();
        throw err;
      }
      await this.cancelScansAfterRevoke(userId);
      return { bodyDataConsent: false, grantedAt: null };
    }

    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!current) throw new UserNotFoundException();
    if (!current.isActive) throw new AccountDeactivatedException();

    await this.prisma.user.updateMany({
      where: { id: userId, bodyDataConsentAt: null },
      data: { bodyDataConsentAt: new Date() },
    });
    const stored = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { bodyDataConsentAt: true },
    });
    if (!stored) throw new UserNotFoundException();
    return {
      bodyDataConsent: stored.bodyDataConsentAt !== null,
      grantedAt: stored.bodyDataConsentAt?.toISOString() ?? null,
    };
  }

  /**
   * Withdrawing consent stops processing now: a scan in flight is cancelled and its photos deleted. Best
   * effort, because the revocation itself is already stored and must never fail; if this step fails the
   * result handler still refuses to write for an account without consent.
   */
  private async cancelScansAfterRevoke(userId: string): Promise<void> {
    try {
      await this.bodyDetect.cancelActive(userId);
    } catch (err) {
      this.logger.error(`Could not cancel the body scan after consent was revoked: ${String(err)}`);
    }
  }
}
