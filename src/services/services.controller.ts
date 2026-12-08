import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { MedicalServicesService } from './services.service.js';
import { CreateServiceDto, UpdateServiceDto } from './dto/service.dto.js';

@ApiTags('services')
@Controller()
export class MedicalServicesController {
  constructor(private readonly servicesService: MedicalServicesService) {}

  @Post('clinics/:id/services')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Add a medical service to a clinic — admin only' })
  create(@Param('id') clinicId: string, @Body() dto: CreateServiceDto) {
    return this.servicesService.create(clinicId, dto);
  }

  @Get('clinics/:id/services')
  @ApiOperation({ summary: 'List active services of a clinic (public)' })
  list(@Param('id') clinicId: string, @Query() pagination: PaginationDto) {
    return this.servicesService.listByClinic(clinicId, pagination);
  }

  @Patch('services/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update/deactivate a service — admin only' })
  update(@Param('id') id: string, @Body() dto: UpdateServiceDto) {
    return this.servicesService.update(id, dto);
  }
}
