import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationsProcessor } from './notifications.processor.js';
import { ReminderScheduler } from './reminder.scheduler.js';

const redisUrl = process.env.REDIS_URL;
const useQueue = Boolean(redisUrl);

function redisConnection() {
  if (!redisUrl) return { host: 'localhost', port: 6379 };
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: url.password || undefined,
    username: url.username || undefined,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
  };
}

@Module({
  imports: useQueue
    ? [
        BullModule.forRoot({ connection: redisConnection() }),
        BullModule.registerQueue({ name: 'notifications' }),
      ]
    : [],
  controllers: [NotificationsController],
  providers: [NotificationsService, ReminderScheduler, ...(useQueue ? [NotificationsProcessor] : [])],
  exports: [NotificationsService],
})
export class NotificationsModule {}
