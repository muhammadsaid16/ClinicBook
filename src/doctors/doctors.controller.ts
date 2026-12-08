import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import type { AuthenticatedUser } from '../common/types.js';
import { DoctorsService } from './doctors.service.js';
import {
  CreateDoctorDto,
  ListDoctorsDto,
  UpdateDoctorMeDto,
  WorkingHourDto,
} from './dto/doctor.dto.js';

@ApiTags('doctors')
@Controller()
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Post('clinics/:id/doctors')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a doctor (login + profile) inside a clinic — admin only' })
  createInClinic(@Param('id') clinicId: string, @Body() dto: CreateDoctorDto) {
    return this.doctorsService.createInClinic(clinicId, dto);
  }

  @Get('doctors')
  @ApiOperation({ summary: 'List/search doctors (public)' })
  list(@Query() dto: ListDoctorsDto) {
    return this.doctorsService.list(dto);
  }

  @Get('doctors/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR')
  @ApiOperation({ summary: 'My doctor profile' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.doctorsService.getByUserId(user.id);
  }

  @Patch('doctors/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR')
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateDoctorMeDto) {
    return this.doctorsService.updateByUserId(user.id, dto);
  }

  @Get('doctors/:id')
  @ApiOperation({ summary: 'Get one doctor with rating (public)' })
  getOne(@Param('id') id: string) {
    return this.doctorsService.getByIdWithRating(id);
  }

  @Get('doctors/:id/working-hours')
  listWorkingHours(@Param('id') id: string) {
    return this.doctorsService.listWorkingHours(id);
  }

  @Post('doctors/:id/working-hours')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('DOCTOR', 'ADMIN')
  @ApiOperation({ summary: 'Set a working day for a doctor (self or admin)' })
  async upsertWorkingHour(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') doctorId: string,
    @Body() dto: WorkingHourDto,
  ) {
    if (user.role === 'DOCTOR') {
      const own = await this.doctorsService.getByUserId(user.id);
      if (own.id !== doctorId) throw new ForbiddenException('You can only set your own working hours');
    }
    return this.doctorsService.upsertWorkingHour(doctorId, dto);
  }
}
