import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import type { AuthenticatedUser } from '../common/types.js';
import { BookingsService } from './bookings.service.js';
import { CancelBookingDto, CreateBookingDto, ListBookingsDto } from './dto/booking.dto.js';

@ApiTags('bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'My bookings (patient), my appointments (doctor), all (admin)' })
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() pagination: ListBookingsDto,
  ) {
    return this.bookingsService.listMine(user, pagination, pagination.status);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('PATIENT')
  @ApiOperation({ summary: 'Book an appointment (slot conflicts return 409)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBookingDto) {
    return this.bookingsService.create(user.id, dto);
  }

  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get a booking (patient owner, doctor, or admin)' })
  getOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookingsService.getOneForUser(user, id);
  }

  @Patch(':id/cancel')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cancel a booking (patients: up to 24h before, configurable)' })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: CancelBookingDto) {
    return this.bookingsService.cancel(user, id, dto);
  }

  @Patch(':id/complete')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR', 'ADMIN')
  @ApiOperation({ summary: 'Mark an appointment completed (doctor/admin)' })
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookingsService.complete(user, id);
  }

  @Patch(':id/no-show')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR', 'ADMIN')
  @ApiOperation({ summary: 'Mark an appointment as no-show (doctor/admin)' })
  noShow(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookingsService.markNoShow(user, id);
  }
}

@ApiTags('doctors')
@Controller('doctors')
export class DoctorAvailabilityController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get(':id/availability')
  @ApiOperation({ summary: 'Available slots for a doctor on a date (public)' })
  @ApiQuery({ name: 'date', required: true, example: '2026-12-14', description: 'YYYY-MM-DD (UTC)' })
  @ApiQuery({ name: 'serviceId', required: false })
  availability(
    @Param('id') doctorId: string,
    @Query('date') date: string,
    @Query('serviceId') serviceId?: string,
  ) {
    return this.bookingsService.getAvailability(doctorId, date, serviceId);
  }
}
