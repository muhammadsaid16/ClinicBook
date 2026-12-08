import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationCreated } from '../realtime/events.js';

export const NOTIFICATIONS_QUEUE = 'notifications';

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  relatedId?: string;
}

/**
 * Notifications are always persisted first (source of truth, readable via
 * GET /notifications). Delivery is then dispatched: through BullMQ when
 * REDIS_URL is configured, otherwise inline (logged). The in-app record
 * exists either way, so nothing is lost when Redis is down.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    @Optional() @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue?: Queue,
  ) {}

  async create(input: CreateNotificationInput) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        relatedId: input.relatedId,
      },
    });

    const jobPayload = {
      notificationId: notification.id,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
    };

    if (this.queue) {
      await this.queue.add('deliver', jobPayload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      });
    } else {
      this.logger.log(`[inline-delivery] ${JSON.stringify(jobPayload)}`);
    }

    this.events.emit(NotificationCreated, {
      userId: input.userId,
      notificationId: notification.id,
      type: input.type,
      title: input.title,
    });
    return notification;
  }

  async listForUser(userId: string, unreadOnly = false) {
    return this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { isRead: false } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(userId: string, notificationId: string): Promise<boolean> {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
    return result.count > 0;
  }
}
