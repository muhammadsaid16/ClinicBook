import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import type { AuthenticatedUser } from '../common/types.js';
import { ClinicsService } from './clinics.service.js';
import { CreateClinicDto, UpdateClinicDto } from './dto/clinic.dto.js';

@ApiTags('clinics')
@Controller('clinics')
export class ClinicsController {
  constructor(private readonly clinicsService: ClinicsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a clinic (admin only)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateClinicDto) {
    return this.clinicsService.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List clinics (public)' })
  @ApiQuery({ name: 'search', required: false })
  list(@Query() pagination: PaginationDto, @Query('search') search?: string) {
    return this.clinicsService.list(pagination, search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one clinic (public)' })
  getOne(@Param('id') id: string) {
    return this.clinicsService.getByIdOrThrow(id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  update(@Param('id') id: string, @Body() dto: UpdateClinicDto) {
    return this.clinicsService.update(id, dto);
  }
}
