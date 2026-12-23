import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './services/auth.service';
import { TokenService } from './services/token.service';
import { GoogleAuthService } from './services/google-auth.service';
import { PasswordChangeService, type RequestContext } from './services/password-change.service';
import { VerificationService } from './services/verification.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { GoogleAuthDto } from './dto/google-auth.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResetPasswordRequestDto } from './dto/reset-password-request.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { RefreshCsrfGuard } from './guards/refresh-csrf.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import {
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
  clearRefreshCookie,
} from './utils/refresh-cookie.util';
import { InvalidRefreshTokenException } from './exceptions/auth.exceptions';

type RequestWithCookies = Request & { cookies?: Record<string, string> };

/** Who made the request, as recorded on the account security events (`AuthEvent`). */
function requestContext(req: Request): RequestContext {
  return { ip: req.ip, userAgent: req.get('user-agent') ?? undefined };
}

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly googleAuth: GoogleAuthService,
    private readonly verification: VerificationService,
    private readonly passwordChange: PasswordChangeService,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a new consumer account' })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.register(dto, requestContext(req));
    setRefreshCookie(res, result.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Authenticate and receive a token pair' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.login(dto);
    setRefreshCookie(res, result.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return result;
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in or register via a Google ID token' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async google(
    @Body() dto: GoogleAuthDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.googleAuth.signIn(dto.idToken);
    setRefreshCookie(res, result.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RefreshCsrfGuard)
  @ApiOperation({ summary: 'Exchange a refresh token for a new token pair' })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const raw = req.cookies?.[REFRESH_COOKIE_NAME] ?? dto.refreshToken;
    if (!raw) throw new InvalidRefreshTokenException();

    const pair = await this.tokens.rotateRefreshToken(raw);
    setRefreshCookie(res, pair.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return pair;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RefreshCsrfGuard)
  @ApiOperation({ summary: 'Revoke the current refresh token' })
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true }> {
    const raw = req.cookies?.[REFRESH_COOKIE_NAME] ?? dto.refreshToken;
    if (raw) await this.tokens.revokeRefreshToken(raw);
    clearRefreshCookie(res);
    return { success: true };
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirm an email address with the token from the verification email' })
  async verifyEmail(@Body() dto: VerifyEmailDto): Promise<{ success: true }> {
    await this.verification.consumeEmailVerification(dto.email, dto.token);
    return { success: true };
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } }) // SECURITY.md §2.4: 3/hour
  @ApiOperation({ summary: 'Re-send the verification email for the current account' })
  async resendVerification(
    @CurrentUser() user: AuthUser,
    @Req() req: RequestWithCookies,
  ): Promise<{ success: true }> {
    const { ip, userAgent } = requestContext(req);
    await this.verification.resendEmailVerification(user.id, ip, userAgent);
    return { success: true };
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({
    summary: 'Send a password reset email (always 200 -- never reveals account existence)',
  })
  async forgotPassword(
    @Body() dto: ResetPasswordRequestDto,
    @Req() req: RequestWithCookies,
  ): Promise<{ success: true }> {
    const { ip, userAgent } = requestContext(req);
    await this.verification.requestPasswordReset(dto.email, ip, userAgent);
    return { success: true };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({
    summary: 'Reset a password with the token from the reset email; revokes all sessions',
  })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{ success: true }> {
    await this.verification.consumePasswordReset(dto.email, dto.token, dto.newPassword);
    return { success: true };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Change the password of the signed-in account; ends every session and starts a new one',
    description:
      'Confirms the current password (a wrong one is a 403, counted toward the same per-account ' +
      'backoff as login), stores the new one, revokes every refresh token and returns a fresh token ' +
      'pair for this device. Access tokens already issued on other devices expire on their own ' +
      'schedule (15 minutes). Accounts with no password (Google-only) get the same 403.',
  })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.passwordChange.change(user.id, dto, requestContext(req));
    // The old refresh token is revoked, so a browser holding it in its cookie needs the new one.
    setRefreshCookie(res, result.refreshToken, this.tokens.refreshTokenTtlSeconds);
    return result;
  }
}
