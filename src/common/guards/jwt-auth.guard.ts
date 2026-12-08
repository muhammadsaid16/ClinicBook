import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedUser, Role } from '../types.js';
import { ACCESS_COOKIE, readCookie } from '../../auth/auth-cookies.js';

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
  type?: string;
}

/**
 * Verifies an access cookie or Bearer token and attaches { id, email, role }
 * to the request. Refresh tokens carry type:'refresh' and are rejected here.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AuthenticatedUser;
    }>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : readCookie(request.headers.cookie, ACCESS_COOKIE);
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      if (payload.type === 'refresh') {
        throw new UnauthorizedException('Refresh token cannot be used as access token');
      }
      request.user = { id: payload.sub, email: payload.email, role: payload.role };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
