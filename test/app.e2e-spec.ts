/**
 * Full-flow e2e: register/verify -> admin creates clinic/doctor/service ->
 * availability -> booking (+409 on double-book) -> payment intent ->
 * signed webhook (+401 on bad signature, idempotent replay) ->
 * complete -> review -> notifications/stats -> WebSocket realtime event.
 *
 * Run via `bun run test:e2e` which first pushes the schema to test.db.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { io, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import { AppModule } from './../src/app.module.js';
import { signWebhookPayload } from './../src/payments/webhook-signature.util.js';

const auth = (cookie: string) => ({ Cookie: cookie });
const cookieValue = (res: { headers: Record<string, string | string[] | undefined> }, name: string) => {
  const cookies = res.headers['set-cookie'];
  const values = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  const cookie = values.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  return cookie.split(';', 1)[0];
};

function slotInDays(daysFromNow: number, hourUtc = 10): { dateISO: string; startAtISO: string } {
  const date = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  const startAtISO = date.toISOString();
  return { dateISO: startAtISO.slice(0, 10), startAtISO };
}

describe('ClinicBook flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let webhookSecret: string;
  let baseUrl: string;

  let adminCookie: string;
  let patientCookie: string;
  let doctorCookie: string;
  let clinicId: string;
  let doctorId: string;
  let serviceId: string;
  let bookingId: string;
  let paymentProviderRef: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.payment.deleteMany();
    await prisma.review.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.workingHour.deleteMany();
    await prisma.medicalService.deleteMany();
    await prisma.doctorProfile.deleteMany();
    await prisma.clinic.deleteMany();
    await prisma.user.deleteMany();
    await prisma.user.create({
      data: {
        email: 'admin@clinicbook.dev',
        passwordHash: await bcrypt.hash('Admin123!', 12),
        fullName: 'Platform Admin',
        role: 'ADMIN',
        isEmailVerified: true,
      },
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    webhookSecret = app.get(ConfigService).getOrThrow<string>('PAYMENT_WEBHOOK_SECRET');
    await app.init();
    const httpServer = app.getHttpServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  }, 60_000);

  it('GET /health reports ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('registers a patient, rejects bad input, and verifies email with the dev token', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'not-an-email', fullName: 'X', password: 'x' })
      .expect(400);

    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'patient@clinicbook.dev', fullName: 'Demo Patient', password: 'Patient123!' })
      .expect(201);
    patientCookie = cookieValue(res, 'clinicbook_access');
    expect(res.body.user.role).toBe('PATIENT');
    expect(res.body.devEmailVerifyToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/auth/verify-email')
      .send({ token: res.body.devEmailVerifyToken })
      .expect(200);

    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set(auth(patientCookie))
      .expect(200);
    expect(me.body.isEmailVerified).toBe(true);
    expect(me.body.passwordHash).toBeUndefined();
  });

  it('rotates refresh tokens and rejects reuse of the old one', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'patient@clinicbook.dev', password: 'Patient123!' })
      .expect(200);

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', cookieValue(login, 'clinicbook_refresh'))
      .expect(200);
    patientCookie = cookieValue(refreshed, 'clinicbook_access');

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', cookieValue(login, 'clinicbook_refresh'))
      .expect(401);
  });

  it('logs in the seeded admin and forbids patients from creating clinics', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@clinicbook.dev', password: 'Admin123!' })
      .expect(200);
    adminCookie = cookieValue(login, 'clinicbook_access');

    await request(app.getHttpServer())
      .post('/clinics')
      .set(auth(patientCookie))
      .send({ name: 'Nope Clinic', address: '1 Nowhere St' })
      .expect(403);
  });

  it('admin creates clinic, doctor, working hours and service', async () => {
    const clinic = await request(app.getHttpServer())
      .post('/clinics')
      .set(auth(adminCookie))
      .send({ name: 'Smile Dental Center', address: '12 Tahrir St, Cairo' })
      .expect(201);
    clinicId = clinic.body.id;

    const doctor = await request(app.getHttpServer())
      .post(`/clinics/${clinicId}/doctors`)
      .set(auth(adminCookie))
      .send({
        email: 'doctor@clinicbook.dev',
        fullName: 'Dr. Sara Ahmed',
        password: 'Doctor123!',
        specialty: 'Dentistry',
        consultationFeeCents: 50000,
      })
      .expect(201);
    doctorId = doctor.body.id;

    for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek += 1) {
      await request(app.getHttpServer())
        .post(`/doctors/${doctorId}/working-hours`)
        .set(auth(adminCookie))
        .send({ dayOfWeek, startTime: '09:00', endTime: '17:00' })
        .expect(201);
    }

    const service = await request(app.getHttpServer())
      .post(`/clinics/${clinicId}/services`)
      .set(auth(adminCookie))
      .send({ name: 'Consultation', durationMinutes: 30, priceCents: 50000 })
      .expect(201);
    serviceId = service.body.id;

    const doctorLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'doctor@clinicbook.dev', password: 'Doctor123!' })
      .expect(200);
    doctorCookie = cookieValue(doctorLogin, 'clinicbook_access');
  });

  it('shows the slot as available, books it, then 409s a double booking', async () => {
    const { dateISO, startAtISO } = slotInDays(3);

    const availability = await request(app.getHttpServer())
      .get(`/doctors/${doctorId}/availability?date=${dateISO}&serviceId=${serviceId}`)
      .expect(200);
    expect(availability.body.slots).toContain(startAtISO);

    const booking = await request(app.getHttpServer())
      .post('/bookings')
      .set(auth(patientCookie))
      .send({ doctorId, serviceId, startAt: startAtISO })
      .expect(201);
    bookingId = booking.body.id;
    expect(booking.body.status).toBe('CONFIRMED');
    expect(booking.body.endAt).toBe(new Date(new Date(startAtISO).getTime() + 30 * 60_000).toISOString());

    await request(app.getHttpServer())
      .post('/bookings')
      .set(auth(patientCookie))
      .send({ doctorId, serviceId, startAt: startAtISO })
      .expect(409);

    const after = await request(app.getHttpServer())
      .get(`/doctors/${doctorId}/availability?date=${dateISO}&serviceId=${serviceId}`)
      .expect(200);
    expect(after.body.slots).not.toContain(startAtISO);
  });

  it('creates a payment intent and processes the signed webhook idempotently', async () => {
    const intent = await request(app.getHttpServer())
      .post(`/payments/bookings/${bookingId}/intent`)
      .set(auth(patientCookie))
      .expect(201);
    paymentProviderRef = intent.body.providerRef;
    expect(intent.body.amountCents).toBe(50000);
    expect(intent.body.status).toBe('PENDING');

    const body = JSON.stringify({ providerRef: paymentProviderRef, status: 'PAID' });
    await request(app.getHttpServer())
      .post('/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-webhook-signature', 'deadbeef')
      .send(body)
      .expect(401);

    const signature = signWebhookPayload(body, webhookSecret);
    const paid = await request(app.getHttpServer())
      .post('/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-webhook-signature', signature)
      .send(body)
      .expect(201);
    expect(paid.body.status).toBe('PAID');

    // Replay must be a safe no-op.
    const replay = await request(app.getHttpServer())
      .post('/payments/webhook')
      .set('content-type', 'application/json')
      .set('x-webhook-signature', signature)
      .send(body)
      .expect(201);
    expect(replay.body.status).toBe('PAID');

    const booking = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set(auth(patientCookie))
      .expect(200);
    expect(booking.body.paymentStatus).toBe('PAID');
  });

  it('simulates a successful mock payment in dev mode', async () => {
    const { startAtISO } = slotInDays(6, 13);
    const booking = await request(app.getHttpServer())
      .post('/bookings')
      .set(auth(patientCookie))
      .send({ doctorId, serviceId, startAt: startAtISO })
      .expect(201);

    const intent = await request(app.getHttpServer())
      .post(`/payments/bookings/${booking.body.id}/intent`)
      .set(auth(patientCookie))
      .expect(201);

    const paid = await request(app.getHttpServer())
      .post(`/payments/${intent.body.id}/simulate-success`)
      .set(auth(patientCookie))
      .expect(201);
    expect(paid.body.status).toBe('PAID');

    const fetched = await request(app.getHttpServer())
      .get(`/bookings/${booking.body.id}`)
      .set(auth(patientCookie))
      .expect(200);
    expect(fetched.body.paymentStatus).toBe('PAID');
  });

  it('enforces the 24h patient cancellation window', async () => {
    const { startAtISO } = slotInDays(4, 11);
    const booking = await request(app.getHttpServer())
      .post('/bookings')
      .set(auth(patientCookie))
      .send({ doctorId, serviceId, startAt: startAtISO })
      .expect(201);

    // Move it inside the window directly in DB, then cancel as patient.
    await prisma.booking.update({
      where: { id: booking.body.id },
      data: { startAt: new Date(Date.now() + 60 * 60 * 1000), endAt: new Date(Date.now() + 90 * 60 * 1000) },
    });
    await request(app.getHttpServer())
      .patch(`/bookings/${booking.body.id}/cancel`)
      .set(auth(patientCookie))
      .send({ reason: 'too late' })
      .expect(403);
  });

  it('doctor completes the appointment and the patient reviews it once', async () => {
    await request(app.getHttpServer())
      .patch(`/bookings/${bookingId}/complete`)
      .set(auth(doctorCookie))
      .expect(200);

    const review = await request(app.getHttpServer())
      .post('/reviews')
      .set(auth(patientCookie))
      .send({ bookingId, rating: 5, comment: 'Excellent care' })
      .expect(201);
    expect(review.body.rating).toBe(5);

    await request(app.getHttpServer())
      .post('/reviews')
      .set(auth(patientCookie))
      .send({ bookingId, rating: 4 })
      .expect(409);

    const list = await request(app.getHttpServer())
      .get(`/doctors/${doctorId}/reviews`)
      .expect(200);
    expect(list.body.avgRating).toBe(5);
    expect(list.body.meta.total).toBe(1);

    // Status filter on /bookings/mine (regression: validation pipe must accept it)
    const completed = await request(app.getHttpServer())
      .get('/bookings/mine?status=COMPLETED&limit=50')
      .set(auth(patientCookie))
      .expect(200);
    expect(completed.body.items.some((b: { id: string }) => b.id === bookingId)).toBe(true);
    expect(completed.body.items.every((b: { status: string }) => b.status === 'COMPLETED')).toBe(true);
  });

  it('delivers notifications and admin stats reflect the paid payment', async () => {
    const notifications = await request(app.getHttpServer())
      .get('/notifications')
      .set(auth(patientCookie))
      .expect(200);
    const types = notifications.body.map((n: { type: string }) => n.type);
    expect(types).toContain('BOOKING_CONFIRMED');
    expect(types).toContain('PAYMENT_PAID');

    const stats = await request(app.getHttpServer())
      .get('/admin/stats')
      .set(auth(adminCookie))
      .expect(200);
    expect(stats.body.revenueCents).toBe(100000);
    expect(stats.body.paidPaymentsCount).toBe(2);
  });

  it('pushes booking.created to the patient over WebSocket', async () => {
    const socket: Socket = io(baseUrl, { extraHeaders: { Cookie: patientCookie }, transports: ['websocket'] });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('socket connect timeout')), 5000);
        socket.on('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        socket.on('connect_error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });

      const created = new Promise<{ bookingId: string }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('booking.created timeout')), 5000);
        socket.on('booking.created', (payload: { bookingId: string }) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });

      const { startAtISO } = slotInDays(5, 12);
      await request(app.getHttpServer())
        .post('/bookings')
        .set(auth(patientCookie))
        .send({ doctorId, serviceId, startAt: startAtISO })
        .expect(201);

      const payload = await created;
      expect(payload.bookingId).toBeTruthy();
    } finally {
      socket.disconnect();
    }
  }, 30_000);
});
