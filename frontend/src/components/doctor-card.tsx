import Link from 'next/link';
import { ArrowRight, MapPin } from '@phosphor-icons/react';
import { formatMoney, type Doctor } from '@/lib/api';
import { Stars } from './ui';

export function DoctorCard({ doctor }: { doctor: Doctor }) {
  const initials = doctor.user.fullName
    .replace(/^Dr\.?\s*/i, '')
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <article className="group flex h-full flex-col rounded-2xl border border-white/10 bg-zinc-950 p-5 transition duration-300 hover:border-cyan-300/40 hover:bg-zinc-900/70">
      <div className="flex items-start gap-4">
        <span
          className="font-display flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white text-lg font-bold text-black"
          aria-hidden
        >
          {initials}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-white">{doctor.user.fullName}</h3>
          <p className="mono text-[11px] uppercase tracking-[0.18em] text-cyan-300">{doctor.specialty}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <Stars value={doctor.avgRating ?? 0} />
            <span className="text-xs text-zinc-400">
              {doctor.avgRating ? doctor.avgRating.toFixed(1) : 'New'} ({doctor.reviewsCount ?? 0})
            </span>
          </div>
        </div>
      </div>

      <p className="mt-4 flex items-start gap-1.5 text-sm text-zinc-400">
        <MapPin className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
        <span>
          {doctor.clinic.name} — {doctor.clinic.address}
        </span>
      </p>

      {doctor.bio ? <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-zinc-500">{doctor.bio}</p> : null}

      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
        <div>
          <p className="mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">Visit from</p>
          <p className="text-lg font-semibold text-white">{formatMoney(doctor.consultationFeeCents)}</p>
        </div>
        <Link
          href={`/doctors/${doctor.id}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-black transition group-hover:bg-cyan-300"
          aria-label={`Book with ${doctor.user.fullName}`}
        >
          Book <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      {!doctor.isAccepting ? (
        <p className="mono mt-3 text-[11px] uppercase tracking-widest text-amber-300">Not accepting bookings</p>
      ) : null}
    </article>
  );
}
