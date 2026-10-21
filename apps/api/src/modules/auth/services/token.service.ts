import * as crypto from 'node:crypto';
import { Prisma } from '@serendeva/database';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { InvalidRefreshTokenException } from '../exceptions/auth.exceptions';

export interface TokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
}

interface AccessPayload {
  readonly sub: string;
  readonly role: Role;
  readonly jti: string;
  readonly type: 'access';
}

interface RefreshPayload {
  readonly sub: string;
  readonly familyId: string;
  readonly jti: string;
  readonly type: 'refresh';
}

/** Issues, rotates, and revokes JWT access/refresh token pairs (SECURITY.md §2.1). */
@Injectable()
export class TokenService {
  private readonly accessJwt: JwtService;
  private readonly refreshJwt: JwtService;
  private readonly accessTtl: number;
  private readonly refreshTtl: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    const accessSecret = config.getOrThrow<string>('jwt.accessSecret');
    const refreshSecret = config.getOrThrow<string>('jwt.refreshSecret');
    this.accessTtl = config.get<number>('jwt.accessTtl') ?? 900;
    this.refreshTtl = config.get<number>('jwt.refreshTtl') ?? 604800;
    this.accessJwt = new JwtService({
      secret: accessSecret,
      signOptions: { expiresIn: this.accessTtl },
    });
    this.refreshJwt = new JwtService({
      secret: refreshSecret,
      signOptions: { expiresIn: this.refreshTtl },
    });
  }

  async issueTokenPair(user: { id: string; role: Role }): Promise<TokenPair> {
    const familyId = crypto.randomUUID();
    return this.issueForFamily(user, familyId);
  }

  async rotateRefreshToken(rawRefreshToken: string): Promise<TokenPair> {
    const payload = this.verifyRefreshJwt(rawRefreshToken);
    const tokenHash = this.hash(rawRefreshToken);

    // Atomic conditional claim: only one concurrent caller can flip revokedAt
    // null -> now for this tokenHash. Postgres's row-level locking on this
    // single UPDATE is what actually closes the TOCTOU race in production.
    const claim = await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (claim.count === 0) {
      // Lost the race (another request already claimed it a moment ago), or
      // this is genuine reuse of an already-rotated/revoked token — stolen
      // refresh token replay. Either way, nuke the whole family if it exists.
      if (row) {
        await this.prisma.refreshToken.updateMany({
          where: { familyId: row.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new InvalidRefreshTokenException();
    }

    // claim.count === 1: this call atomically claimed (and revoked) the
    // token — it's now the sole owner of this single-use refresh token.
    if (!row) throw new InvalidRefreshTokenException();
    if (row.expiresAt < new Date()) throw new InvalidRefreshTokenException();

    const user = await this.prisma.user.findUnique({ where: { id: row.userId } });
    if (!user || !user.isActive) throw new InvalidRefreshTokenException();

    return this.issueForFamily({ id: user.id, role: user.role as Role }, payload.familyId);
  }

  async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    const tokenHash = this.hash(rawRefreshToken);
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!row || row.revokedAt) return; // idempotent — logout of an unknown/already-dead token is a no-op
    await this.prisma.refreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
  }

  /** `db` lets a caller revoke inside its own transaction (account deletion does). */
  async revokeAllForUser(
    userId: string,
    db: Pick<Prisma.TransactionClient, 'refreshToken'> = this.prisma,
  ): Promise<void> {
    await db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  get accessTokenTtlSeconds(): number {
    return this.accessTtl;
  }

  get refreshTokenTtlSeconds(): number {
    return this.refreshTtl;
  }

  private async issueForFamily(
    user: { id: string; role: Role },
    familyId: string,
  ): Promise<TokenPair> {
    const accessPayload: AccessPayload = {
      sub: user.id,
      role: user.role,
      jti: crypto.randomUUID(),
      type: 'access',
    };
    const refreshPayload: RefreshPayload = {
      sub: user.id,
      familyId,
      jti: crypto.randomUUID(),
      type: 'refresh',
    };

    const accessToken = await this.accessJwt.signAsync(accessPayload);
    const refreshToken = await this.refreshJwt.signAsync(refreshPayload);

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: this.hash(refreshToken),
        familyId,
        userId: user.id,
        expiresAt: new Date(Date.now() + this.refreshTtl * 1000),
      },
    });

    return { accessToken, refreshToken };
  }

  private verifyRefreshJwt(rawRefreshToken: string): RefreshPayload {
    try {
      const payload = this.refreshJwt.verify<RefreshPayload>(rawRefreshToken);
      if (payload.type !== 'refresh') throw new InvalidRefreshTokenException();
      return payload;
    } catch {
      throw new InvalidRefreshTokenException();
    }
  }

  private hash(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}
