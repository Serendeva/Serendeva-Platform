import { Injectable } from '@nestjs/common';
import { MAX_PUSH_TOKENS_PER_USER, type RegisterPushTokenInput } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { isUniqueViolation } from '../../../infrastructure/database/prisma-errors';

/**
 * The registry of phones that may be pushed to. A token is a credential (whoever holds it can push
 * to that phone), so it is never logged and never returned: callers get nothing back.
 */
@Injectable()
export class PushTokenService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Idempotent. A token belongs to one account at a time: if another account holds it (the phone was
   * handed over, or signed in as someone else) it moves to the caller, so the previous owner stops
   * getting this phone's pushes. An account keeps at most `MAX_PUSH_TOKENS_PER_USER` phones; the
   * least recently registered ones go first.
   */
  async register(userId: string, input: RegisterPushTokenInput): Promise<void> {
    try {
      await this.upsert(userId, input);
    } catch (err) {
      // Two accounts registering the same token at once: both see "no row" and one create loses.
      if (!isUniqueViolation(err)) throw err;
      await this.upsert(userId, input);
    }
  }

  private async upsert(userId: string, { token, platform }: RegisterPushTokenInput): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.pushToken.upsert({
        where: { token },
        create: { token, userId, platform },
        update: { userId, platform, lastSeenAt: new Date() },
      });
      const keep = await tx.pushToken.findMany({
        where: { userId },
        orderBy: { lastSeenAt: 'desc' },
        take: MAX_PUSH_TOKENS_PER_USER,
        select: { id: true },
      });
      await tx.pushToken.deleteMany({
        where: { userId, id: { notIn: keep.map((row) => row.id) } },
      });
    });
  }

  /** Only the caller's own row goes; a token someone else holds is left alone (and not revealed). */
  async unregister(userId: string, token: string): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { token, userId } });
  }

  async removeAllForUser(userId: string): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { userId } });
  }

  /** Tokens to push to now. A deactivated account (deletion pending) gets nothing. */
  async tokensForUser(userId: string): Promise<string[]> {
    const rows = await this.prisma.pushToken.findMany({
      where: { userId, user: { isActive: true } },
      select: { token: true },
    });
    return rows.map((row) => row.token);
  }

  /** Tokens Expo reported dead. */
  async removeTokens(tokens: readonly string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.prisma.pushToken.deleteMany({ where: { token: { in: [...tokens] } } });
  }
}
