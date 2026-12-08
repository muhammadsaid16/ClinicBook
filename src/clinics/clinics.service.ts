import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate, type PaginationDto } from '../common/dto/pagination.dto.js';
import type { CreateClinicDto, UpdateClinicDto } from './dto/clinic.dto.js';

@Injectable()
export class ClinicsService {
  constructor(private readonly prisma: PrismaService) {}

  create(ownerId: string, dto: CreateClinicDto) {
    return this.prisma.clinic.create({
      data: {
        name: dto.name,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        ownerId,
      },
      include: { owner: { select: { id: true, fullName: true, email: true } } },
    });
  }

  async list(pagination: PaginationDto, search?: string) {
    const where = search ? { name: { contains: search } } : {};
    const [items, total] = await Promise.all([
      this.prisma.clinic.findMany({
        where,
        skip: (pagination.page - 1) * pagination.limit,
        take: pagination.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
          _count: { select: { doctors: true, services: true } },
        },
      }),
      this.prisma.clinic.count({ where }),
    ]);
    return paginate(items, total, pagination.page, pagination.limit);
  }

  async getByIdOrThrow(id: string) {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        _count: { select: { doctors: true, services: true, bookings: true } },
      },
    });
    if (!clinic) throw new NotFoundException('Clinic not found');
    return clinic;
  }

  async update(id: string, dto: UpdateClinicDto) {
    await this.getByIdOrThrow(id);
    return this.prisma.clinic.update({ where: { id }, data: dto });
  }
}
