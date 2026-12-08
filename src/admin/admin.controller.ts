import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Platform aggregates: counts, revenue (paid payments, cents), bookings by status' })
  async stats() {
    const [
      users,
      doctors,
      clinics,
      bookingsTotal,
      bookingsByStatus,
      revenue,
      upcomingBookings,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.doctorProfile.count(),
      this.prisma.clinic.count(),
      this.prisma.booking.count(),
      this.prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.payment.aggregate({
        where: { status: 'PAID' },
        _sum: { amountCents: true },
        _count: { _all: true },
      }),
      this.prisma.booking.count({
        where: { status: 'CONFIRMED', startAt: { gt: new Date() } },
      }),
    ]);

    return {
      users,
      doctors,
      clinics,
      bookingsTotal,
      upcomingBookings,
      bookingsByStatus: Object.fromEntries(
        bookingsByStatus.map((row) => [row.status, row._count._all]),
      ),
      paidPaymentsCount: revenue._count._all,
      revenueCents: revenue._sum.amountCents ?? 0,
    };
  }
}
