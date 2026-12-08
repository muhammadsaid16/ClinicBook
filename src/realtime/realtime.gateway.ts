import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { OnEvent } from '@nestjs/event-emitter';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Role } from '../common/types.js';
import { ACCESS_COOKIE, readCookie } from '../auth/auth-cookies.js';
import {
  BookingCancelled,
  BookingCreated,
  BookingUpdated,
  NotificationCreated,
  PaymentUpdated,
  type BookingEventPayload,
  type PaymentEventPayload,
} from './events.js';

interface SocketUser {
  id: string;
  role: Role;
  doctorId?: string;
  clinicId?: string;
}

/**
 * Real-time gateway. Browser clients authenticate with the HttpOnly access
 * cookie; non-browser clients may pass a JWT in the Socket.IO auth payload.
 * Rooms: `user:<id>`, `role:<role>`, plus `doctor:<profileId>` and
 * `clinic:<clinicId>` for doctor profiles. Business services publish
 * domain events via EventEmitter2; this gateway fans them out to rooms.
 */
@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3101', credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ??
        readCookie(client.handshake.headers.cookie, ACCESS_COOKIE);
      if (!token) throw new Error('missing token');
      const payload = await this.jwtService.verifyAsync<{ sub: string; role: Role; type?: string }>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });
      if (payload.type === 'refresh') throw new Error('refresh token not allowed');

      const userData: SocketUser = { id: payload.sub, role: payload.role };
      if (payload.role === 'DOCTOR') {
        const profile = await this.prisma.doctorProfile.findUnique({
          where: { userId: payload.sub },
          select: { id: true, clinicId: true },
        });
        if (profile) {
          userData.doctorId = profile.id;
          userData.clinicId = profile.clinicId;
        }
      }
      client.data.user = userData;
      await client.join(`user:${userData.id}`);
      await client.join(`role:${userData.role}`);
      if (userData.doctorId) await client.join(`doctor:${userData.doctorId}`);
      if (userData.clinicId) await client.join(`clinic:${userData.clinicId}`);
      client.emit('connected', { userId: userData.id, role: userData.role });
    } catch {
      this.logger.warn(`Rejected socket connection ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Socket disconnected ${client.id}`);
  }

  @SubscribeMessage('ping')
  handlePing(): { pong: true; at: string } {
    return { pong: true, at: new Date().toISOString() };
  }

  private emitToBookingRooms(event: string, payload: BookingEventPayload): void {
    this.server.to(`user:${payload.patientId}`).emit(event, payload);
    this.server.to(`user:${payload.doctorUserId}`).emit(event, payload);
    this.server.to(`clinic:${payload.clinicId}`).emit(event, payload);
    this.server.to('role:ADMIN').emit(event, payload);
  }

  @OnEvent(BookingCreated)
  onBookingCreated(payload: BookingEventPayload): void {
    this.emitToBookingRooms('booking.created', payload);
  }

  @OnEvent(BookingCancelled)
  onBookingCancelled(payload: BookingEventPayload): void {
    this.emitToBookingRooms('booking.cancelled', payload);
  }

  @OnEvent(BookingUpdated)
  onBookingUpdated(payload: BookingEventPayload): void {
    this.emitToBookingRooms('booking.updated', payload);
  }

  @OnEvent(PaymentUpdated)
  onPaymentUpdated(payload: PaymentEventPayload): void {
    this.server.to(`user:${payload.patientId}`).emit('payment.updated', payload);
    this.server.to('role:ADMIN').emit('payment.updated', payload);
  }

  @OnEvent(NotificationCreated)
  onNotificationCreated(payload: { userId: string; notificationId: string; type: string; title: string }): void {
    this.server.to(`user:${payload.userId}`).emit('notification.created', payload);
  }
}
