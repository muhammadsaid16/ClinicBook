import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate, type PaginationDto } from '../common/dto/pagination.dto.js';
import type { CreateReviewDto } from './dto/review.dto.js';

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(patientId: string, dto: CreateReviewDto) {
    const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.patientId !== patientId) {
      throw new ForbiddenException('You can only review your own appointments');
    }
    if (booking.status !== 'COMPLETED') {
      throw new BadRequestException('Only completed appointments can be reviewed');
    }
    const existing = await this.prisma.review.findUnique({ where: { bookingId: dto.bookingId } });
    if (existing) throw new ConflictException('This appointment was already reviewed');

    return this.prisma.review.create({
      data: {
        bookingId: dto.bookingId,
        patientId,
        doctorId: booking.doctorId,
        rating: dto.rating,
        comment: dto.comment,
      },
      include: { patient: { select: { id: true, fullName: true } } },
    });
  }

  async listForDoctor(doctorId: string, pagination: PaginationDto) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId } });
    if (!doctor) throw new NotFoundException('Doctor not found');
    const where = { doctorId };
    const [items, total, aggregate] = await Promise.all([
      this.prisma.review.findMany({
        where,
        skip: (pagination.page - 1) * pagination.limit,
        take: pagination.limit,
        orderBy: { createdAt: 'desc' },
        include: { patient: { select: { id: true, fullName: true } } },
      }),
      this.prisma.review.count({ where }),
      this.prisma.review.aggregate({ where, _avg: { rating: true } }),
    ]);
    return {
      ...paginate(items, total, pagination.page, pagination.limit),
      avgRating: aggregate._avg.rating === null ? null : Number(aggregate._avg.rating.toFixed(2)),
    };
  }
}
