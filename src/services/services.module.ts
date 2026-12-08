import { Module } from '@nestjs/common';
import { MedicalServicesController } from './services.controller.js';
import { MedicalServicesService } from './services.service.js';

@Module({
  controllers: [MedicalServicesController],
  providers: [MedicalServicesService],
  exports: [MedicalServicesService],
})
export class MedicalServicesModule {}
