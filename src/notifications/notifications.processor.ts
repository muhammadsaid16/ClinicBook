import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';

/**
 * Consumes notification delivery jobs. In production this is where the
 * email/SMS send would happen (SMTP/SMS provider); the DB record created
 * by NotificationsService already covers in-app delivery.
 */
@Processor('notifications')
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  async process(job: Job): Promise<void> {
    this.logger.log(`[email-delivery] job=${job.id} payload=${JSON.stringify(job.data)}`);
  }
}
