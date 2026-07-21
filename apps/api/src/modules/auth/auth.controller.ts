import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './services/auth.service';
import { TokenService } from './services/token.service';
import { GoogleAuthService } from './services/google-auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { GoogleAuthDto } from './dto/google-auth.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { RefreshCsrfGuard } from './guards/refresh-csrf.guard';
import {
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
  clearRefreshCookie,
} from './utils/refresh-cookie.util';
import { InvalidRefreshTokenException } from './exceptions/auth.exceptions';

type RequestWithCookies = Request & { cookies?: Record<string, string> };

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly googleAuth: GoogleAuthService,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a new consumer account' })
  @ApiResponse({ status: 201, type: AuthResponseDto })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.register(dto);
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
}
