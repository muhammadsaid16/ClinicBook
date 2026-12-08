# ClinicBook API

A complete appointment-booking backend for clinics: patients browse doctors and
available slots, book appointments, pay online, and review their visits — while
clinics/doctors manage schedules and get notified in real time.

Built with **NestJS 12 (ESM) + TypeScript + Prisma**. SQLite for zero-infra local
development, PostgreSQL + Redis in production via Docker Compose.

## Features

- **Authentication & roles** — JWT access/refresh tokens with refresh-token
  rotation and reuse detection, `PATIENT / DOCTOR / ADMIN` RBAC, email
  verification and password-reset tokens (hashed at rest, single-use, expiring);
  browser sessions use HttpOnly, SameSite cookies
- **Clinics, doctors, services** — admin-managed clinics; doctors are created
  with their login in one transaction; per-doctor weekly working hours
- **Availability engine** — slot generation from working hours + service
  duration, minus existing bookings; cached with version-based invalidation
- **Concurrent booking protection** — booking requests take a per-doctor DB row
  lock before checking overlaps, so competing requests serialize and the loser
  gets `409`
- **Cancellation policy** — patients can cancel up to 24h before (configurable);
  paid bookings are auto-refunded on cancel
- **Payments** — mock provider with a realistic flow: create intent → provider
  charges → **HMAC-signed webhook** marks payment + booking paid. Webhook
  handling is idempotent under replays
- **Notifications** — persisted in-app notifications delivered inline, or through
  a **BullMQ queue** (3 retries, exponential backoff) when `REDIS_URL` is set;
  hourly cron sends 24h reminders exactly once per booking
- **Real-time** — WebSocket gateway (`booking.created/cancelled/updated`,
  `payment.updated`, `notification.created`) fanned out to per-user / per-doctor /
  per-clinic / admin rooms, authenticated with the JWT access token
- **Reviews** — one review per completed appointment; aggregate ratings on doctors
- **Platform hardening** — DTO validation (`class-validator`, non-whitelisted
  fields rejected), global rate limiting, request logging, Zod-validated env,
  Swagger/OpenAPI docs at `/docs`, health endpoint with DB ping

## Tech stack

| Layer | Choice |
|---|---|
| Framework | NestJS 12 (ESM, `NodeNext` imports) |
| Language | TypeScript (strict) |
| ORM / DB | Prisma 6 — SQLite (dev) / PostgreSQL (prod), money as integer cents |
| Validation | class-validator + class-transformer, Zod for env |
| Auth | @nestjs/jwt, bcryptjs, SHA-256 hashed rotating refresh tokens |
| Realtime | @nestjs/websockets + socket.io |
| Queue / jobs | BullMQ (optional via `REDIS_URL`), @nestjs/schedule cron |
| Cache | @nestjs/cache-manager (availability, version-invalidated) |
| Docs | @nestjs/swagger at `/docs` |
| Tests | Vitest unit + Supertest/socket.io-client e2e |
| Infra | Docker Compose (Postgres 16 + Redis 7), multi-stage Dockerfile |

## Quick start (zero infra, SQLite)

```bash
bun install
cp .env.example .env          # then set real secrets: openssl rand -hex 32
bun run db:push               # create prisma/dev.db from the schema
bun run db:seed               # demo admin / clinic / doctor / patient
bun run start:dev             # http://localhost:3000  (docs at /docs)
```

Demo accounts (from the seed):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@clinicbook.dev` | `Admin123!` |
| Doctor | `doctor@clinicbook.dev` | `Doctor123!` |
| Patient | `patient@clinicbook.dev` | `Patient123!` |

## Production: PostgreSQL + Redis

```bash
docker compose up -d          # postgres:5432, redis:6379
```

1. In `prisma/schema.prisma`, change the datasource provider to `"postgresql"`.
2. Set `DATABASE_URL="postgresql://clinicbook:clinicbook@localhost:5432/clinicbook?schema=public"`.
3. Set `REDIS_URL=redis://localhost:6379` to enable the BullMQ delivery worker.
4. `bunx prisma migrate dev` (or `prisma db push`), then `bun run db:seed`,
   `bun run build && bun run start:prod`.

The schema intentionally avoids dialect-specific types (statuses are strings,
money is integer cents), so switching providers is a one-line change.

## Cloudflare Workers deployment

The frontend uses vinext to run the existing Next.js App Router on Workers.
Cloudflare currently documents vinext as beta, so keep the existing Next.js
scripts available and review its compatibility dashboard before treating this
deployment path as a stable production platform.

The NestJS API runs in a Cloudflare Container and requires a Workers Paid plan.
The API Worker configuration is [`wrangler.api.jsonc`](wrangler.api.jsonc).
Before deploying it:

1. Create a PostgreSQL database with a public TLS connection string and set it
   as the `DATABASE_URL` Worker secret. The database must accept connections
   from Cloudflare Containers.
2. Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PAYMENT_WEBHOOK_SECRET`,
   and `FRONTEND_ORIGIN` as Worker secrets. Use distinct random secrets for
   production. `FRONTEND_ORIGIN` must be the exact HTTPS frontend origin.
3. Deploy with `bun run deploy:workers-api` from this repository root.
4. Set `NEXT_PUBLIC_API_URL` to the HTTPS API origin, then build and deploy the
   frontend from `frontend/` with `bun run build:vinext` and
   `bun run deploy:vinext`.

Use a custom domain for the frontend and API under the same registered site
when using the app's `SameSite=Strict` authentication cookies. Separate
`workers.dev` hostnames may be treated as cross-site by browsers and prevent
those cookies from being sent. The frontend URL and API URL are not known until
the Cloudflare Worker domains are assigned.

## Environment variables

See [`.env.example`](.env.example). Required: `DATABASE_URL`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PAYMENT_WEBHOOK_SECRET`
(all validated at startup with Zod). Optional: `REDIS_URL`,
`FRONTEND_ORIGIN` (default `http://localhost:3101`),
`BOOKING_CANCEL_WINDOW_HOURS` (default 24), `PAYMENT_PROVIDER` (default `MOCK`).

## API overview

Public: `GET /health`, `GET /docs`, `GET /clinics`, `GET /doctors`,
`GET /doctors/:id`, `GET /doctors/:id/working-hours`,
`GET /doctors/:id/availability?date=YYYY-MM-DD&serviceId=…`,
`GET /clinics/:id/services`, `GET /doctors/:id/reviews`.

Auth: `POST /auth/register|login|refresh|logout|verify-email|forgot-password|reset-password`.

Patients: `POST /bookings`, `GET /bookings/mine`, `PATCH /bookings/:id/cancel`,
`POST /payments/bookings/:id/intent`, `POST /reviews`, `GET/PATCH /users/me`,
`GET /notifications`, `PATCH /notifications/:id/read`.

Doctors: `GET /bookings/mine`, `PATCH /bookings/:id/complete|no-show`,
`GET/PATCH /doctors/me`, `POST /doctors/:id/working-hours` (own profile).

Admin: `POST/PATCH /clinics`, `POST /clinics/:id/doctors`,
`POST /clinics/:id/services`, `PATCH /services/:id`, `GET /admin/stats`.

Payments webhook (provider → us, HMAC-SHA256 signature over the raw body):

```bash
BODY='{"providerRef":"mock_…","status":"PAID"}'
SIG=$(printf %s "$BODY" | openssl dgst -sha256 -hmac "$PAYMENT_WEBHOOK_SECRET" | awk '{print $NF}')
curl -X POST localhost:3000/payments/webhook \
  -H 'content-type: application/json' -H "x-webhook-signature: $SIG" -d "$BODY"
```

Real-time (client):

```ts
import { io } from 'socket.io-client';
const socket = io('http://localhost:3000', { withCredentials: true });
socket.on('booking.created', (booking) => { /* … */ });
```

## Booking rules (the interesting part)

- A slot is `[start, start + service.duration)` and must fit inside the doctor's
  working hours for that weekday (UTC). Past slots are never offered or accepted.
- Booking creation runs **inside a transaction**: it locks the doctor's row,
  re-reads doctor/service, verifies working hours, checks for overlapping
  `CONFIRMED` bookings, then inserts. Concurrent requests for one doctor
  serialize; a request for an already-booked slot gets `409`.
- Availability responses are cached per `(doctor, date, service)`; any
  create/cancel bumps a per-(doctor, day) **version counter**, invalidating all
  cached variants for that day at once.
- Patients may cancel ≥ `BOOKING_CANCEL_WINDOW_HOURS` before the appointment;
  doctors/admins may cancel any future appointment. Cancelling a paid booking
  refunds the payment (`REFUNDED`) in the same transaction.
- Bookings move `CONFIRMED → COMPLETED | NO_SHOW | CANCELLED`; only `COMPLETED`
  bookings can be reviewed, exactly once.

Payments: creating an intent is idempotent (one payment per booking). The
webhook verifies `x-webhook-signature` with a timing-safe HMAC comparison,
is safe to replay (already-`PAID` payments are no-ops), and updates
`booking.paymentStatus` transactionally with the payment.

Auth details: browser access and refresh tokens are HttpOnly cookies; access
tokens live 15m and refresh tokens 7d are stored server-side only as SHA-256
hashes. Refresh tokens rotate on every use and carry a unique `jti` (so
rotation within the same second still yields a distinct token). Presenting a
rotated-out refresh token revokes the whole session (reuse detection). Set
`FRONTEND_ORIGIN` to the exact frontend origin when deploying; production
cookies require HTTPS.

## Tests

```bash
bun run test        # unit: slot math, webhook signatures, health controller
bun run test:e2e    # full flow against a throwaway SQLite DB (test.db)
```

The e2e suite drives the real HTTP + WebSocket stack: registration → email
verification → refresh rotation/reuse → admin provisioning → availability →
double-booking `409` → payment intent → bad-signature `401` → signed webhook →
idempotent replay → cancellation-window `403` → complete → review → admin
stats, plus a live `booking.created` socket event.

## Project structure

```
src/
  auth/         register/login/refresh rotation, verify + reset tokens
  users/        profile (me)
  clinics/      clinic CRUD (admin)
  doctors/      doctor login+profile provisioning, working hours, ratings
  services/     medical services per clinic
  bookings/     availability engine, race-safe booking, cancel/complete flows
  payments/     intents, HMAC webhook (idempotent)
  notifications/ persisted notifications, BullMQ worker, reminder cron
  reviews/      post-appointment reviews + aggregates
  realtime/     WebSocket gateway + domain events
  admin/        platform stats
  common/       guards (JWT/RBAC), decorators, pagination, logging interceptor
  config/       Zod env validation
  prisma/       global PrismaService
scripts/seed.mjs  demo data
prisma/schema.prisma
```

## Frontend (`frontend/`)

Next.js 16 + React 19 + Tailwind CSS 4, Phosphor icons, dark "Power" style —
type-led hero with a **live availability panel**, doctor directory with
specialty/clinic filters and pagination, and role dashboards:

- **Patient** (`/dashboard`): book from live, race-safe slots → demo checkout
  (intent + simulated webhook) → cancel/review appointments → live
  notifications over Socket.IO.
- **Doctor** (`/doctor`): edit public profile and fee, set weekly working
  hours, complete / no-show appointments, read reviews.
- **Admin** (`/admin`): platform stats and revenue, create clinics, doctor
  accounts, and bookable services.

```bash
# terminal 1 — API (from repo root)
bun run db:push && bun run db:seed
bun run start:dev            # http://localhost:3000  (Swagger: /docs)

# terminal 2 — web app
cd frontend && bun install
cp .env.example .env.local   # only if the API is not on :3000
bun run dev                  # http://localhost:3101
```

Demo accounts (passwords are in `scripts/seed.mjs`): the login page has
one-tap demo buttons for patient, doctor, and admin.

## Known limitations

- Working hours are interpreted in **UTC** (no per-clinic timezone yet) — fine
  for a single-region demo; a real deployment would store a clinic timezone.
- The payment provider is a mock (`PAYMENT_PROVIDER=MOCK`); swap
  `PaymentsService` internals for Stripe/Paymob — the intent + signed-webhook
  contract stays the same.
- Notification delivery beyond the DB record is a logged hook: when Redis is
  configured the BullMQ processor is where SMTP/SMS sending plugs in.
- Dev-only: `register` / `forgot-password` include the raw token in the
  response when `APP_ENV != production` (simulating the email channel).

## CV bullets you can honestly claim

- Designed and built a production-style NestJS 12 appointment-booking API
  (clinics, doctors, availability, bookings, payments, reviews, notifications).
- Implemented serialized slot booking with per-doctor database locking,
  transactional overlap checks, and cache-versioned availability endpoints.
- Built JWT auth with refresh-token rotation, reuse detection, and single-use
  hashed verification/reset tokens; RBAC via guards/decorators.
- Integrated a payment flow with HMAC-signed, idempotent webhooks and
  transactional booking/payment state updates.
- Added real-time booking/payment events over authenticated WebSockets and a
  BullMQ-backed notification worker with scheduled reminders.
- Covered core logic with unit tests and the full user journey with e2e tests
  (HTTP + WebSocket) against a real database.
- Shipped a matching Next.js frontend covering all three roles — booking,
  mock checkout, live notifications, doctor schedule management, and admin
  analytics.
