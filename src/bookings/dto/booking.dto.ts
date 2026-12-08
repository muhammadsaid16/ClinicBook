import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';

export class CreateBookingDto {
  @ApiProperty({ description: 'DoctorProfile id' })
  @IsString()
  doctorId!: string;

  @ApiProperty({ description: 'MedicalService id (must belong to the doctor’s clinic)' })
  @IsString()
  serviceId!: string;

  @ApiProperty({ example: '2026-12-14T09:30:00.000Z', description: 'Appointment start (ISO 8601, UTC)' })
  @IsDateString()
  startAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

/** Mine-list query: pagination + optional status filter (CONFIRMED, COMPLETED, …). */
export class ListBookingsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Booking status filter' })
  @IsOptional()
  @IsString()
  status?: string;
}

export class CancelBookingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
