import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Cache } from 'cache-manager';
import type { Booking } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { paginate, type PaginationDto } from '../common/dto/pagination.dto.js';
import type { AuthenticatedUser } from '../common/types.js';
import { BookingCancelled, BookingCreated, BookingUpdated } from '../realtime/events.js';
import {
  generateSlotStarts,
  isWithinWorkingHours,
  weekdayOf,
} from './availability.util.js';
import type { CancelBookingDto, CreateBookingDto } from './dto/booking.dto.js';

const ACTIVE_STATUS = 'CONFIRMED';
const AVAILABILITY_TTL_MS = 60_000;

const bookingInclude = {
  patient: { select: { id: true, fullName: true, email: true, phone: true } },
  doctor: {
    include: {
      user: { select: { id: true, fullName: true, email: true } },
    },
  },
  clinic: { select: { id: true, name: true, address: true } },
  service: true,
  payment: true,
} as const;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  private availabilityCacheKey(doctorId: string, date: string, serviceId?: string): string {
    return `availability:${doctorId}:${date}:${serviceId ?? 'default'}`;
  }

  private availabilityVersionKey(doctorId: string, date: string): string {
    return `availability-version:${doctorId}:${date}`;
  }

  /**
   * Availability is cached per (doctor, date, service). Booking changes bump
   * a version counter for that doctor+day, which invalidates every cached
   * variant at once without needing to enumerate cache keys.
   */
  private async bumpAvailabilityVersion(doctorId: string, date: string): Promise<void> {
    const key = this.availabilityVersionKey(doctorId, date);
    const current = (await this.cache.get<number>(key)) ?? 0;
    await this.cache.set(key, current + 1, 24 * 60 * 60 * 1000);
  }

  // ---------------------------------------------------------------- availability
  async getAvailability(doctorId: string, date: string, serviceId?: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId } });
    if (!doctor) throw new NotFoundException('Doctor not found');
    if (!doctor.isAccepting) {
      return { doctorId, date, slots: [] as string[], isAccepting: false };
    }

    let durationMinutes = 30;
    if (serviceId) {
      const service = await this.prisma.medicalService.findUnique({ where: { id: serviceId } });
      if (!service) throw new NotFoundException('Service not found');
      if (service.clinicId !== doctor.clinicId) {
        throw new BadRequestException('Service does not belong to the doctor’s clinic');
      }
      if (!service.isActive) throw new BadRequestException('Service is not active');
      durationMinutes = service.durationMinutes;
    }

    const version = (await this.cache.get<number>(this.availabilityVersionKey(doctorId, date))) ?? 0;
    const cacheKey = `${this.availabilityCacheKey(doctorId, date, serviceId)}:v${version}`;
    const cached = await this.cache.get<string[]>(cacheKey);
    if (cached) return { doctorId, date, slots: cached, isAccepting: true };

    let slots: string[] = [];
    try {
      const workingHour = await this.prisma.workingHour.findUnique({
        where: { doctorId_dayOfWeek: { doctorId, dayOfWeek: weekdayOf(date) } },
      });
      if (workingHour) {
        const dayStart = new Date(`${date}T00:00:00.000Z`);
        const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
        const busy = await this.prisma.booking.findMany({
          where: {
            doctorId,
            status: ACTIVE_STATUS,
            startAt: { lt: dayEnd },
            endAt: { gt: dayStart },
          },
          select: { startAt: true, endAt: true },
        });
        slots = generateSlotStarts({
          dateISO: date,
          startTime: workingHour.startTime,
          endTime: workingHour.endTime,
          durationMinutes,
          busy,
        });
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Invalid date')) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    await this.cache.set(cacheKey, slots, AVAILABILITY_TTL_MS);
    return { doctorId, date, slots, isAccepting: true };
  }

  // ---------------------------------------------------------------- create
  async create(patientId: string, dto: CreateBookingDto) {
    const startAt = new Date(dto.startAt);
    if (Number.isNaN(startAt.getTime())) throw new BadRequestException('Invalid startAt');
    if (startAt.getTime() <= Date.now()) {
      throw new BadRequestException('Cannot book a slot in the past');
    }

    const booking = await this.prisma.$transaction(async (tx) => {
      // Serialize new bookings per doctor. The atomic row update takes a lock
      // that remains held until commit, so the overlap query below sees any
      // booking created by a request that was waiting on this same doctor.
      const lock = await tx.doctorProfile.updateMany({
        where: { id: dto.doctorId },
        data: { bookingLockVersion: { increment: 1 } },
      });
      if (lock.count === 0) throw new NotFoundException('Doctor not found');

      const doctor = await tx.doctorProfile.findUnique({ where: { id: dto.doctorId } });
      if (!doctor) throw new NotFoundException('Doctor not found');
      if (!doctor.isAccepting) throw new BadRequestException('Doctor is not accepting bookings');

      const service = await tx.medicalService.findUnique({ where: { id: dto.serviceId } });
      if (!service) throw new NotFoundException('Service not found');
      if (!service.isActive) throw new BadRequestException('Service is not active');
      if (service.clinicId !== doctor.clinicId) {
        throw new BadRequestException('Service does not belong to the doctor’s clinic');
      }

      const endAt = new Date(startAt.getTime() + service.durationMinutes * 60_000);
      const dateISO = startAt.toISOString().slice(0, 10);
      const workingHour = await tx.workingHour.findUnique({
        where: { doctorId_dayOfWeek: { doctorId: doctor.id, dayOfWeek: startAt.getUTCDay() } },
      });
      if (!workingHour || !isWithinWorkingHours(startAt, service.durationMinutes, workingHour, dateISO)) {
        throw new BadRequestException('Requested time is outside the doctor’s working hours');
      }

      // The per-doctor lock makes this check and insert serial with competing
      // booking requests, including on PostgreSQL.
      const clash = await tx.booking.findFirst({
        where: {
          doctorId: doctor.id,
          status: ACTIVE_STATUS,
          startAt: { lt: endAt },
          endAt: { gt: startAt },
        },
        select: { id: true },
      });
      if (clash) throw new ConflictException('This slot is already booked');

      return tx.booking.create({
        data: {
          patientId,
          doctorId: doctor.id,
          clinicId: doctor.clinicId,
          serviceId: service.id,
          startAt,
          endAt,
          notes: dto.notes,
        },
        include: bookingInclude,
      });
    });

    await this.bumpAvailabilityVersion(booking.doctorId, booking.startAt.toISOString().slice(0, 10));
    await this.notifications.create({
      userId: patientId,
      type: 'BOOKING_CONFIRMED',
      title: 'Booking confirmed',
      body: `Your appointment is confirmed for ${booking.startAt.toISOString()}.`,
      relatedId: booking.id,
    });
    await this.notifications.create({
      userId: booking.doctor.userId,
      type: 'BOOKING_CREATED',
      title: 'New booking',
      body: `New appointment booked for ${booking.startAt.toISOString()}.`,
      relatedId: booking.id,
    });
    this.events.emit(BookingCreated, {
      bookingId: booking.id,
      patientId,
      doctorUserId: booking.doctor.userId,
      doctorId: booking.doctorId,
      clinicId: booking.clinicId,
      startAt: booking.startAt,
      status: booking.status,
    });
    return booking;
  }

  // ---------------------------------------------------------------- reads
  private async getBookingOrThrow(id: string): Promise<Booking> {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  async getOneForUser(user: AuthenticatedUser, id: string) {
    const booking = await this.prisma.booking.findUnique({ where: { id }, include: bookingInclude });
    if (!booking) throw new NotFoundException('Booking not found');
    if (user.role === 'PATIENT' && booking.patientId !== user.id) {
      throw new ForbiddenException('You do not have access to this booking');
    }
    if (user.role === 'DOCTOR' && booking.doctor.userId !== user.id) {
      throw new ForbiddenException('You do not have access to this booking');
    }
    return booking;
  }

  async listMine(user: AuthenticatedUser, pagination: PaginationDto, status?: string) {
    const where: Record<string, unknown> = {};
    if (user.role === 'PATIENT') where.patientId = user.id;
    else if (user.role === 'DOCTOR') where.doctor = { userId: user.id };
    if (status) where.status = status;
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        skip: (pagination.page - 1) * pagination.limit,
        take: pagination.limit,
        orderBy: { startAt: 'desc' },
        include: bookingInclude,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return paginate(items, total, pagination.page, pagination.limit);
  }

  // ---------------------------------------------------------------- transitions
  async cancel(user: AuthenticatedUser, id: string, dto: CancelBookingDto) {
    const found = await this.getOneForUser(user, id);
    if (found.status !== ACTIVE_STATUS) {
      throw new BadRequestException(`Cannot cancel a booking in status ${found.status}`);
    }
    const now = Date.now();
    if (found.startAt.getTime() <= now) {
      throw new BadRequestException('Cannot cancel a past appointment');
    }
    if (user.role === 'PATIENT') {
      const windowHours = Number(this.config.get('BOOKING_CANCEL_WINDOW_HOURS') ?? 24);
      const earliestCancelAt = found.startAt.getTime() - windowHours * 60 * 60 * 1000;
      if (now > earliestCancelAt) {
        throw new ForbiddenException(
          `Patients can cancel up to ${windowHours}h before the appointment; contact the clinic afterwards`,
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: dto.reason },
        include: bookingInclude,
      });
      if (booking.paymentStatus === 'PAID') {
        await tx.booking.update({ where: { id }, data: { paymentStatus: 'REFUNDED' } });
        await tx.payment.updateMany({
          where: { bookingId: id, status: 'PAID' },
          data: { status: 'REFUNDED' },
        });
        booking.paymentStatus = 'REFUNDED';
      }
      return booking;
    });

    await this.bumpAvailabilityVersion(updated.doctorId, updated.startAt.toISOString().slice(0, 10));
    const counterpartId = user.role === 'PATIENT' ? updated.doctor.userId : updated.patientId;
    await this.notifications.create({
      userId: counterpartId,
      type: 'BOOKING_CANCELLED',
      title: 'Booking cancelled',
      body: `The appointment at ${updated.startAt.toISOString()} was cancelled.`,
      relatedId: updated.id,
    });
    this.events.emit(BookingCancelled, {
      bookingId: updated.id,
      patientId: updated.patientId,
      doctorUserId: updated.doctor.userId,
      doctorId: updated.doctorId,
      clinicId: updated.clinicId,
      startAt: updated.startAt,
      status: updated.status,
    });
    return updated;
  }

  private async transition(
    user: AuthenticatedUser,
    id: string,
    nextStatus: 'COMPLETED' | 'NO_SHOW',
    eventLabel: string,
  ) {
    if (user.role === 'PATIENT') {
      throw new ForbiddenException('Only the doctor or an admin can update appointment outcome');
    }
    const found = await this.getOneForUser(user, id);
    if (found.status !== ACTIVE_STATUS) {
      throw new BadRequestException(`Cannot set ${nextStatus} on a booking in status ${found.status}`);
    }
    const updated = await this.prisma.booking.update({
      where: { id },
      data: { status: nextStatus },
      include: bookingInclude,
    });
    await this.notifications.create({
      userId: updated.patientId,
      type: 'BOOKING_UPDATED',
      title: `Appointment ${eventLabel}`,
      body: `Your appointment at ${updated.startAt.toISOString()} was marked ${eventLabel}.`,
      relatedId: updated.id,
    });
    this.events.emit(BookingUpdated, {
      bookingId: updated.id,
      patientId: updated.patientId,
      doctorUserId: updated.doctor.userId,
      doctorId: updated.doctorId,
      clinicId: updated.clinicId,
      startAt: updated.startAt,
      status: updated.status,
    });
    return updated;
  }

  complete(user: AuthenticatedUser, id: string) {
    return this.transition(user, id, 'COMPLETED', 'completed');
  }

  markNoShow(user: AuthenticatedUser, id: string) {
    return this.transition(user, id, 'NO_SHOW', 'no-show');
  }
}
