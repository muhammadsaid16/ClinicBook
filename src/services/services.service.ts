import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate, type PaginationDto } from '../common/dto/pagination.dto.js';
import type { CreateServiceDto, UpdateServiceDto } from './dto/service.dto.js';

@Injectable()
export class MedicalServicesService {
  constructor(private readonly prisma: PrismaService) {}

  async getByIdOrThrow(id: string) {
    const service = await this.prisma.medicalService.findUnique({ where: { id } });
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }

  async create(clinicId: string, dto: CreateServiceDto) {
    const clinic = await this.prisma.clinic.findUnique({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clinic not found');
    return this.prisma.medicalService.create({
      data: {
        clinicId,
        name: dto.name,
        description: dto.description,
        durationMinutes: dto.durationMinutes,
        priceCents: dto.priceCents,
      },
    });
  }

  async listByClinic(clinicId: string, pagination: PaginationDto) {
    const where = { clinicId, isActive: true };
    const [items, total] = await Promise.all([
      this.prisma.medicalService.findMany({
        where,
        skip: (pagination.page - 1) * pagination.limit,
        take: pagination.limit,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.medicalService.count({ where }),
    ]);
    return paginate(items, total, pagination.page, pagination.limit);
  }

  async update(id: string, dto: UpdateServiceDto) {
    await this.getByIdOrThrow(id);
    return this.prisma.medicalService.update({ where: { id }, data: dto });
  }
}
