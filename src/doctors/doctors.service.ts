import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate } from '../common/dto/pagination.dto.js';
import { hashPassword } from '../auth/auth.service.js';
import type {
  CreateDoctorDto,
  ListDoctorsDto,
  UpdateDoctorMeDto,
  WorkingHourDto,
} from './dto/doctor.dto.js';

const doctorInclude = {
  user: { select: { id: true, fullName: true, email: true, phone: true, isEmailVerified: true } },
  clinic: { select: { id: true, name: true, address: true } },
  workingHours: true,
} as const;

@Injectable()
export class DoctorsService {
  constructor(private readonly prisma: PrismaService) {}

  async createInClinic(clinicId: string, dto: CreateDoctorDto) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');

    const existingUser = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existingUser) throw new ConflictException('Email already registered');

    const passwordHash = await hashPassword(dto.password);
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          fullName: dto.fullName,
          phone: dto.phone,
          role: 'DOCTOR',
          isEmailVerified: true, // created by an admin on the doctor's behalf
        },
      });
      return tx.doctorProfile.create({
        data: {
          userId: user.id,
          clinicId,
          specialty: dto.specialty,
          consultationFeeCents: dto.consultationFeeCents,
          bio: dto.bio,
        },
        include: doctorInclude,
      });
    });
  }

  private ratingMap(doctorIds: string[]): Promise<Map<string, { avg: number | null; count: number }>> {
    return this.prisma.review
      .groupBy({
        by: ['doctorId'],
        where: { doctorId: { in: doctorIds } },
        _avg: { rating: true },
        _count: { _all: true },
      })
      .then((rows) => {
        const map = new Map<string, { avg: number | null; count: number }>();
        for (const row of rows) {
          map.set(row.doctorId, {
            avg: row._avg.rating === null ? null : Number(row._avg.rating.toFixed(2)),
            count: row._count._all,
          });
        }
        return map;
      });
  }

  private withRating<T extends { id: string }>(
    doctor: T,
    ratings: Map<string, { avg: number | null; count: number }>,
  ): T & { avgRating: number | null; reviewsCount: number } {
    const rating = ratings.get(doctor.id);
    return {
      ...doctor,
      avgRating: rating?.avg ?? null,
      reviewsCount: rating?.count ?? 0,
    };
  }

  async list(dto: ListDoctorsDto) {
    const where = {
      ...(dto.clinicId ? { clinicId: dto.clinicId } : {}),
      ...(dto.specialty ? { specialty: { contains: dto.specialty } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.doctorProfile.findMany({
        where,
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
        orderBy: { createdAt: 'desc' },
        include: doctorInclude,
      }),
      this.prisma.doctorProfile.count({ where }),
    ]);
    const ratings = await this.ratingMap(items.map((d) => d.id));
    return paginate(
      items.map((d) => this.withRating(d, ratings)),
      total,
      dto.page,
      dto.limit,
    );
  }

  async getByIdOrThrow(id: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id }, include: doctorInclude });
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor;
  }

  async getByIdWithRating(id: string) {
    const doctor = await this.getByIdOrThrow(id);
    const ratings = await this.ratingMap([doctor.id]);
    return this.withRating(doctor, ratings);
  }

  async getByUserId(userId: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { userId },
      include: doctorInclude,
    });
    if (!doctor) throw new NotFoundException('Doctor profile not found');
    return doctor;
  }

  async upsertWorkingHour(doctorId: string, dto: WorkingHourDto) {
    await this.getByIdOrThrow(doctorId);
    if (dto.endTime <= dto.startTime) {
      throw new BadRequestException('endTime must be after startTime');
    }
    return this.prisma.workingHour.upsert({
      where: { doctorId_dayOfWeek: { doctorId, dayOfWeek: dto.dayOfWeek } },
      create: {
        doctorId,
        dayOfWeek: dto.dayOfWeek,
        startTime: dto.startTime,
        endTime: dto.endTime,
      },
      update: { startTime: dto.startTime, endTime: dto.endTime },
    });
  }

  async listWorkingHours(doctorId: string) {
    await this.getByIdOrThrow(doctorId);
    return this.prisma.workingHour.findMany({
      where: { doctorId },
      orderBy: { dayOfWeek: 'asc' },
    });
  }

  async updateByUserId(userId: string, dto: UpdateDoctorMeDto) {
    const doctor = await this.getByUserId(userId);
    return this.prisma.doctorProfile.update({
      where: { id: doctor.id },
      data: dto,
      include: doctorInclude,
    });
  }
}
