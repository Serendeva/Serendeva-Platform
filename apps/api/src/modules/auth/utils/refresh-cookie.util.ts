import type { Response } from 'express';

export const REFRESH_COOKIE_NAME = 'serendeva_rt';
const COOKIE_PATH = '/api/v1/auth';

export function setRefreshCookie(res: Response, token: string, ttlSeconds: number): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: ttlSeconds * 1000,
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: COOKIE_PATH });
}
