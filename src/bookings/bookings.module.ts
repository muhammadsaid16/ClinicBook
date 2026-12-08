import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { BookingsController, DoctorAvailabilityController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [
    CacheModule.register({ ttl: 60_000, max: 500 }),
    NotificationsModule,
  ],
  controllers: [BookingsController, DoctorAvailabilityController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
