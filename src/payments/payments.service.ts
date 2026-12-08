import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentUpdated } from '../realtime/events.js';
import { verifyWebhookPayload } from './webhook-signature.util.js';

interface WebhookPayload {
  providerRef: string;
  status: 'PAID' | 'FAILED';
}

/**
 * Mock payment provider with a signed webhook flow mirroring real gateways
 * (Stripe/Paymob): create an intent -> provider charges -> provider calls
 * the webhook with an HMAC signature -> we mark payment + booking paid.
 * Webhook handling is idempotent: replayed PAID events are safe no-ops.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
  ) {}

  async createIntent(patientId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { service: true, payment: true },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.patientId !== patientId) {
      throw new ForbiddenException('This booking does not belong to you');
    }
    if (booking.status !== 'CONFIRMED') {
      throw new BadRequestException('Only confirmed bookings can be paid');
    }
    if (booking.payment) return booking.payment; // idempotent intent creation

    return this.prisma.payment.create({
      data: {
        bookingId,
        amountCents: booking.service.priceCents,
        currency: 'EGP',
        provider: this.config.get<string>('PAYMENT_PROVIDER') ?? 'MOCK',
        providerRef: `mock_${randomUUID()}`,
      },
    });
  }

  async getForUser(userId: string, role: string, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: { include: { doctor: { include: { user: true } } } } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    const allowed =
      role === 'ADMIN' ||
      payment.booking.patientId === userId ||
      payment.booking.doctor.userId === userId;
    if (!allowed) throw new ForbiddenException('You do not have access to this payment');
    return payment;
  }

  async handleWebhook(rawBody: string, signature: string | undefined) {
    const secret = this.config.getOrThrow<string>('PAYMENT_WEBHOOK_SECRET');
    if (!signature || !verifyWebhookPayload(rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    let payload: WebhookPayload;
    try {
      payload = JSON.parse(rawBody) as WebhookPayload;
    } catch {
      throw new BadRequestException('Invalid webhook body');
    }
    if (!payload.providerRef || !['PAID', 'FAILED'].includes(payload.status)) {
      throw new BadRequestException('Webhook must contain providerRef and status PAID|FAILED');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { providerRef: payload.providerRef },
      include: { booking: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');

    // Idempotency: a replayed PAID webhook returns the current state.
    if (payment.status === 'PAID') return payment;

    if (payload.status === 'FAILED') {
      const updated = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' },
      });
      this.events.emit(PaymentUpdated, {
        paymentId: payment.id,
        bookingId: payment.bookingId,
        patientId: payment.booking.patientId,
        status: updated.status,
        amountCents: updated.amountCents,
      });
      return updated;
    }

    const updated = await this.markPaid(payment);
    return updated;
  }

  /**
   * Dev-only stand-in for the provider charging flow, so the mock checkout
   * is usable end-to-end (the real webhook needs the provider secret).
   * Disabled when APP_ENV=production.
   */
  async simulateSuccess(patientId: string, paymentId: string) {
    if (this.config.get<string>('APP_ENV') === 'production') {
      throw new ForbiddenException('Simulate endpoint is disabled in production');
    }
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { booking: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.booking.patientId !== patientId) {
      throw new ForbiddenException('This payment does not belong to you');
    }
    if (payment.status === 'PAID') return payment;
    if (payment.status !== 'PENDING') {
      throw new BadRequestException(`Cannot complete a payment in status ${payment.status}`);
    }
    return this.markPaid(payment);
  }

  private async markPaid(payment: {
    id: string;
    bookingId: string;
    amountCents: number;
    booking: { patientId: string };
  }) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const paid = await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'PAID', paidAt: new Date() },
      });
      await tx.booking.update({
        where: { id: payment.bookingId },
        data: { paymentStatus: 'PAID' },
      });
      return paid;
    });

    this.logger.log(`Payment ${updated.id} marked PAID`);
    await this.notifications.create({
      userId: payment.booking.patientId,
      type: 'PAYMENT_PAID',
      title: 'Payment received',
      body: `Payment of ${updated.amountCents} cents confirmed for your appointment.`,
      relatedId: payment.bookingId,
    });
    this.events.emit(PaymentUpdated, {
      paymentId: updated.id,
      bookingId: updated.bookingId,
      patientId: payment.booking.patientId,
      status: updated.status,
      amountCents: updated.amountCents,
    });
    return updated;
  }
}
