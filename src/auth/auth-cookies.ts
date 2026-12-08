import type { Response } from 'express';
import type { TokenPair } from './auth.service.js';

export const ACCESS_COOKIE = 'clinicbook_access';
export const REFRESH_COOKIE = 'clinicbook_refresh';

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production',
    sameSite: 'strict' as const,
    path: '/',
    maxAge,
  };
}

export function setAuthCookies(response: Response, tokens: TokenPair): void {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, cookieOptions(15 * 60 * 1000));
  response.cookie(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(7 * 24 * 60 * 60 * 1000));
}

export function clearAuthCookies(response: Response): void {
  response.clearCookie(ACCESS_COOKIE, cookieOptions(0));
  response.clearCookie(REFRESH_COOKIE, cookieOptions(0));
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}
