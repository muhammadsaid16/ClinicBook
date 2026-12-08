import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export type SafeUser = Omit<
  User,
  | 'passwordHash'
  | 'refreshTokenHash'
  | 'emailVerifyTokenHash'
  | 'passwordResetTokenHash'
>;

export function toSafeUser(user: User): SafeUser {
  const {
    passwordHash: _passwordHash,
    refreshTokenHash: _refreshTokenHash,
    emailVerifyTokenHash: _emailVerifyTokenHash,
    passwordResetTokenHash: _passwordResetTokenHash,
    ...safe
  } = user;
  return safe;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async getByIdOrThrow(id: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  create(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    role?: string;
  }): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        phone: input.phone,
        role: input.role ?? 'PATIENT',
      },
    });
  }

  async updateProfile(
    id: string,
    input: { fullName?: string; phone?: string | null },
  ): Promise<SafeUser> {
    const user = await this.prisma.user.update({ where: { id }, data: input });
    return toSafeUser(user);
  }
}
