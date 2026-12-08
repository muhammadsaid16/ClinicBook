import type { ReactNode } from 'react';
import { CalendarBlank, Buildings, Stethoscope, User } from '@phosphor-icons/react';
import { formatDateTime, type Booking } from '@/lib/api';
import { StatusBadge } from './ui';

/**
 * Shared booking display. Role-specific actions (cancel / pay / complete /
 * review) are passed in as children so dashboards own their mutations.
 */
export function BookingCard({ booking, children }: { booking: Booking; children?: ReactNode }) {
  return (
    <article className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-base font-semibold text-white">
            <CalendarBlank className="size-5 text-cyan-300" aria-hidden />
            {formatDateTime(booking.startAt)}
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            {booking.service ? `${booking.service.name} · ${booking.service.durationMinutes} min` : 'Appointment'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={booking.status} />
          <StatusBadge status={booking.paymentStatus} />
        </div>
      </div>

      <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
        <div className="flex items-center gap-2 text-zinc-300">
          <User className="size-4 shrink-0 text-zinc-500" aria-hidden />
          <span className="truncate">{booking.doctor?.user.fullName ?? 'Doctor'}</span>
        </div>
        <div className="flex items-center gap-2 text-zinc-300">
          <Stethoscope className="size-4 shrink-0 text-zinc-500" aria-hidden />
          <span className="truncate">{booking.doctor?.specialty ?? '—'}</span>
        </div>
        <div className="flex items-center gap-2 text-zinc-300">
          <Buildings className="size-4 shrink-0 text-zinc-500" aria-hidden />
          <span className="truncate">{booking.clinic?.name ?? 'Clinic'}</span>
        </div>
      </dl>

      {booking.patient ? (
        <p className="mt-2 text-sm text-zinc-500">
          Patient: <span className="text-zinc-300">{booking.patient.fullName}</span>
          {booking.notes ? <span className="block pt-1">“{booking.notes}”</span> : null}
        </p>
      ) : booking.notes ? (
        <p className="mt-2 text-sm text-zinc-500">“{booking.notes}”</p>
      ) : null}

      {children ? <div className="mt-4 border-t border-white/8 pt-4">{children}</div> : null}
    </article>
  );
}
