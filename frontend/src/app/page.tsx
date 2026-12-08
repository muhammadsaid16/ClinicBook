'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarCheck, CreditCard, MagnifyingGlass, Star } from '@phosphor-icons/react';
import { apiGet, formatTime, type Doctor, type Paginated } from '@/lib/api';
import { DoctorCard } from '@/components/doctor-card';
import { EmptyState, Spinner, Stars } from '@/components/ui';

interface TodaySlots {
  doctor: Doctor;
  slots: string[];
}

export default function HomePage() {
  const router = useRouter();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [today, setToday] = useState<TodaySlots[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet<Paginated<Doctor>>('/doctors?limit=3');
        if (cancelled) return;
        setDoctors(res.items);
        setTotal(res.meta.total);

        const dateISO = new Date().toISOString().slice(0, 10);
        const withSlots = await Promise.all(
          res.items.map(async (doctor) => {
            try {
              const avail = await apiGet<{ slots: string[] }>(
                `/doctors/${doctor.id}/availability?date=${dateISO}`,
              );
              return { doctor, slots: avail.slots.slice(0, 4) };
            } catch {
              return { doctor, slots: [] };
            }
          }),
        );
        if (!cancelled) setToday(withSlots);
      } catch {
        if (!cancelled) setError('Could not reach the API. Is the backend running on port 3000?');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('specialty', query.trim());
    router.push(`/doctors${params.toString() ? `?${params}` : ''}`);
  };

  return (
    <div>
      {/* Hero — asymmetric, type-led (Power style) */}
      <section className="relative overflow-hidden border-b border-white/10">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(720px 420px at 82% 8%, rgba(34,211,238,0.16), transparent 65%), radial-gradient(560px 380px at 8% 92%, rgba(52,211,153,0.10), transparent 65%)',
          }}
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="lg:col-span-7">
            <p className="mono animate-rise inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-cyan-200">
              <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden /> Live availability
            </p>
            <h1 className="font-display animate-rise mt-6 text-6xl font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-7xl lg:text-8xl" style={{ animationDelay: '60ms' }}>
              Care,
              <br />
              booked
              <br />
              <span className="text-cyan-300">in seconds.</span>
            </h1>
            <p className="animate-rise mt-6 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg" style={{ animationDelay: '120ms' }}>
              Browse verified doctors, see their real open slots, book instantly and pay online —
              no phone queues, no double bookings.
            </p>

            <form onSubmit={onSearch} className="animate-rise mt-8 flex max-w-xl flex-col gap-3 sm:flex-row" role="search">
              <label htmlFor="hero-search" className="sr-only">
                Search by specialty
              </label>
              <span className="relative flex-1">
                <MagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-zinc-500" aria-hidden />
                <input
                  id="hero-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Dentistry, Cardiology…"
                  className="min-h-12 w-full rounded-full border border-white/20 bg-zinc-950/80 py-3 pl-12 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-300/60 focus:outline-none"
                />
              </span>
              <button
                type="submit"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-black transition hover:bg-cyan-300"
              >
                Find a doctor <ArrowRight className="size-4" aria-hidden />
              </button>
            </form>

            <div className="animate-rise mt-10 flex flex-wrap gap-x-10 gap-y-4" style={{ animationDelay: '180ms' }}>
              <div>
                <p className="font-display text-3xl font-bold text-white">{total || '—'}</p>
                <p className="mono mt-1 text-[10px] uppercase tracking-[0.2em] text-zinc-500">Doctors listed</p>
              </div>
              <div>
                <p className="font-display text-3xl font-bold text-white">24/7</p>
                <p className="mono mt-1 text-[10px] uppercase tracking-[0.2em] text-zinc-500">Online booking</p>
              </div>
              <div>
                <p className="font-display flex items-center gap-2 text-3xl font-bold text-white">
                  0 <span className="text-lg font-medium text-zinc-400">conflicts</span>
                </p>
                <p className="mono mt-1 text-[10px] uppercase tracking-[0.2em] text-zinc-500">Race-safe slots</p>
              </div>
            </div>
          </div>

          {/* Live panel */}
          <div className="lg:col-span-5">
            <div className="animate-rise rounded-3xl border border-white/12 bg-zinc-950/90 p-5 shadow-2xl shadow-black/60" style={{ animationDelay: '140ms' }}>
              <div className="flex items-center justify-between">
                <p className="mono text-[11px] font-medium uppercase tracking-[0.22em] text-zinc-400">Open today</p>
                <span className="mono rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] uppercase tracking-widest text-emerald-300">
                  Live
                </span>
              </div>
              {loading ? (
                <Spinner label="Loading availability…" />
              ) : error ? (
                <p className="py-8 text-sm leading-relaxed text-zinc-400">{error}</p>
              ) : today.length === 0 ? (
                <p className="py-8 text-sm text-zinc-400">No doctors yet — seed the demo data to see this panel light up.</p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {today.map(({ doctor, slots }) => (
                    <li key={doctor.id} className="py-4 first:pt-1 last:pb-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{doctor.user.fullName}</p>
                          <p className="text-xs text-zinc-500">
                            {doctor.specialty} · {doctor.clinic.name}
                          </p>
                        </div>
                        {doctor.avgRating ? <Stars value={doctor.avgRating} size={13} /> : null}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {slots.length > 0 ? (
                          slots.map((slot) => (
                            <Link
                              key={slot}
                              href={`/doctors/${doctor.id}`}
                              className="mono rounded-lg border border-white/15 px-2.5 py-1 text-xs text-zinc-200 transition hover:border-cyan-300/60 hover:text-cyan-200"
                              aria-label={`Book ${doctor.user.fullName} at ${formatTime(slot)} UTC`}
                            >
                              {formatTime(slot)}
                            </Link>
                          ))
                        ) : (
                          <span className="text-xs text-zinc-500">Fully booked today — check other dates</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Featured doctors */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">Featured</p>
            <h2 className="font-display mt-2 text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">
              Top doctors
            </h2>
          </div>
          <Link href="/doctors" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white transition hover:text-cyan-200">
            View all doctors <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        {loading ? (
          <Spinner label="Loading doctors…" />
        ) : error ? (
          <div className="mt-8">
            <EmptyState title="API unreachable" body={error} />
          </div>
        ) : doctors.length === 0 ? (
          <div className="mt-8">
            <EmptyState title="No doctors yet" body="Run the backend seed (bun run db:seed) and this grid fills with demo doctors." />
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {doctors.map((doctor) => (
              <DoctorCard key={doctor.id} doctor={doctor} />
            ))}
          </div>
        )}
      </section>

      {/* How it works — numbered editorial rows, not commodity cards */}
      <section id="how" className="border-y border-white/10 bg-zinc-950/60">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">How it works</p>
          <h2 className="font-display mt-2 max-w-2xl text-4xl font-bold uppercase leading-[1.02] tracking-tight text-white sm:text-5xl">
            Three steps to your visit
          </h2>

          <ol className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {[
              {
                n: '01',
                icon: MagnifyingGlass,
                title: 'Find your doctor',
                body: 'Filter by specialty or clinic, read real patient ratings, and check consultation fees before you commit to anything.',
              },
              {
                n: '02',
                icon: CalendarCheck,
                title: 'Pick a live slot',
                body: 'Availability is computed from the doctor’s working hours minus existing bookings — if a slot is shown, it is yours to take. Same-second races resolve to exactly one winner.',
              },
              {
                n: '03',
                icon: CreditCard,
                title: 'Pay and get reminded',
                body: 'Confirm with a secure payment, get instant notifications, and receive a reminder 24 hours before your visit. Cancel free up to a day ahead.',
              },
            ].map((step) => (
              <li key={step.n} className="grid gap-4 py-7 sm:grid-cols-12 sm:items-center">
                <span className="font-display text-5xl font-bold text-white/15 sm:col-span-2">
                  {step.n}
                </span>
                <span className="hidden size-12 items-center justify-center rounded-2xl border border-white/12 bg-white/5 sm:col-span-1 sm:flex">
                  <step.icon className="size-6 text-cyan-300" aria-hidden />
                </span>
                <div className="sm:col-span-3">
                  <h3 className="font-display text-xl font-semibold uppercase tracking-wide text-white">{step.title}</h3>
                </div>
                <p className="max-w-xl text-sm leading-relaxed text-zinc-400 sm:col-span-6">{step.body}</p>
              </li>
            ))}
          </ol>

          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-3xl border border-white/12 bg-black p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-white">
                <Star weight="fill" className="size-4 text-cyan-300" aria-hidden /> Every appointment, rated by patients who actually attended.
              </p>
              <p className="mt-1 text-sm text-zinc-500">Reviews unlock only after a completed visit — no fake stars.</p>
            </div>
            <Link
              href="/doctors"
              className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-black transition hover:bg-cyan-300"
            >
              Book now <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
