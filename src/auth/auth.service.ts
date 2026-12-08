import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { toSafeUser, UsersService, type SafeUser } from '../users/users.service.js';
import type { LoginDto, RegisterDto } from './dto/auth.dto.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends TokenPair {
  user: SafeUser;
}

const BCRYPT_ROUNDS = 12;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/** Converts simple duration strings ("15m", "7d", "3600") to seconds. */
export function durationToSeconds(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const match = /^(\d+)([smhd])?$/.exec(value.trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return amount * (multipliers[match[2] ?? 's'] ?? 1);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  private get isProduction(): boolean {
    return this.config.get<string>('APP_ENV') === 'production' || process.env.NODE_ENV === 'production';
  }

  private async issueTokens(user: User): Promise<TokenPair> {
    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      { secret: accessSecret, expiresIn: durationToSeconds(this.config.get<string>('JWT_ACCESS_EXPIRES_IN'), 900) },
    );
    const refreshToken = await this.jwtService.signAsync(
      // jti guarantees every rotation yields a distinct token string, even
      // when issued within the same second as the previous one.
      { sub: user.id, email: user.email, role: user.role, type: 'refresh', jti: randomUUID() },
      { secret: refreshSecret, expiresIn: durationToSeconds(this.config.get<string>('JWT_REFRESH_EXPIRES_IN'), 604800) },
    );
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: hashToken(refreshToken) },
    });
    return { accessToken, refreshToken };
  }

  async register(dto: RegisterDto): Promise<AuthResult & { devEmailVerifyToken?: string }> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await hashPassword(dto.password);
    const user = await this.usersService.create({
      email: dto.email,
      passwordHash,
      fullName: dto.fullName,
      phone: dto.phone,
      role: 'PATIENT', // public registration can never self-assign DOCTOR/ADMIN
    });

    const rawToken = randomBytes(32).toString('hex');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifyTokenHash: hashToken(rawToken),
        emailVerifyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    await this.notifications.create({
      userId: user.id,
      type: 'WELCOME',
      title: 'Welcome to ClinicBook',
      body: 'Your account was created successfully.',
    });

    const tokens = await this.issueTokens(user);
    return {
      ...tokens,
      user: toSafeUser(user),
      // In real deployments the token goes out by email only. Exposing it in
      // the response is a dev convenience guarded by APP_ENV.
      ...(this.isProduction ? {} : { devEmailVerifyToken: rawToken }),
    };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.usersService.findByEmail(dto.email);
    // Same message for unknown email and wrong password (no enumeration).
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const tokens = await this.issueTokens(user);
    return { ...tokens, user: toSafeUser(user) };
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    let payload: { sub: string; type?: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Not a refresh token');
    }
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.refreshTokenHash) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (hashToken(refreshToken) !== user.refreshTokenHash) {
      // A rotated-out token was replayed: treat as theft, kill the session.
      this.logger.warn(`Refresh token reuse detected for user ${user.id}; revoking session`);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: null },
      });
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    const tokens = await this.issueTokens(user); // rotation: old token dies here
    return { ...tokens, user: toSafeUser(user) };
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { refreshTokenHash: null } });
  }

  async verifyEmail(token: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { emailVerifyTokenHash: hashToken(token) },
    });
    if (!user || !user.emailVerifyExpiresAt || user.emailVerifyExpiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired verification token');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true, emailVerifyTokenHash: null, emailVerifyExpiresAt: null },
    });
  }

  async forgotPassword(email: string): Promise<{ message: string; devResetToken?: string }> {
    const user = await this.usersService.findByEmail(email);
    if (user) {
      const rawToken = randomBytes(32).toString('hex');
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: hashToken(rawToken),
          passwordResetExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
      await this.notifications.create({
        userId: user.id,
        type: 'PASSWORD_RESET',
        title: 'Password reset requested',
        body: 'A password reset was requested for your account.',
      });
      if (!this.isProduction) return { message: 'If the email exists, a reset link was sent', devResetToken: rawToken };
    }
    return { message: 'If the email exists, a reset link was sent' };
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { passwordResetTokenHash: hashToken(token) },
    });
    if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        refreshTokenHash: null, // force re-login everywhere
      },
    });
  }
}
