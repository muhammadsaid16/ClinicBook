import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from './notifications.service.js';

/** Hourly: remind patients about bookings starting within 24h (once each). */
@Injectable()
export class ReminderScheduler {
  private readonly logger = new Logger(ReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handleReminders(): Promise<number> {
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const due = await this.prisma.booking.findMany({
      where: {
        status: 'CONFIRMED',
        reminderSentAt: null,
        startAt: { gt: now, lte: in24h },
      },
      include: { doctor: { include: { user: true } }, service: true },
    });

    for (const booking of due) {
      await this.notifications.create({
        userId: booking.patientId,
        type: 'BOOKING_REMINDER',
        title: 'Appointment reminder',
        body: `Reminder: ${booking.service.name} with Dr. ${booking.doctor.user.fullName} at ${booking.startAt.toISOString()}`,
        relatedId: booking.id,
      });
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: { reminderSentAt: new Date() },
      });
    }
    if (due.length > 0) this.logger.log(`Sent ${due.length} booking reminder(s)`);
    return due.length;
  }
}

export function assertNotificationExists(found: boolean): void {
  if (!found) throw new NotFoundException('Notification not found');
}
