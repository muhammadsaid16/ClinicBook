'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, apiGet, apiPatch, apiPost, formatMoney, type Booking, type Doctor, type Paginated, type Review } from '@/lib/api';
import { useRequireRole } from '@/lib/use-require-role';
import { useToast } from '@/components/toast';
import { BookingCard } from '@/components/booking-card';
import { NotificationsPanel } from '@/components/notifications-panel';
import { Button, EmptyState, FieldLabel, Spinner, Stars, inputCls } from '@/components/ui';
import { cn } from '@/lib/utils';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function DoctorDashboardPage() {
  const user = useRequireRole(['DOCTOR']);
  const { toast } = useToast();

  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [profileForm, setProfileForm] = useState({ specialty: '', bio: '', feeEgp: '', isAccepting: true });
  const [savingProfile, setSavingProfile] = useState(false);

  const [hourForm, setHourForm] = useState({ dayOfWeek: 1, startTime: '09:00', endTime: '17:00' });
  const [savingHour, setSavingHour] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const me = await apiGet<Doctor>('/doctors/me');
      setDoctor(me);
      setProfileForm({
        specialty: me.specialty,
        bio: me.bio ?? '',
        feeEgp: String(me.consultationFeeCents / 100),
        isAccepting: me.isAccepting,
      });
      const [bookingRes, reviewRes] = await Promise.all([
        apiGet<Paginated<Booking>>('/bookings/mine?limit=50'),
        apiGet<Paginated<Review>>(`/doctors/${me.id}/reviews?limit=10`).catch(
          () => ({ items: [] as Review[], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } }) as Paginated<Review>,
        ),
      ]);
      setBookings(bookingRes.items);
      setReviews(reviewRes.items);
    } catch {
      setError('Could not load your doctor dashboard. Is the API running?');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const hoursByDay = useMemo(() => {
    const map = new Map<number, { startTime: string; endTime: string }>();
    for (const h of doctor?.workingHours ?? []) map.set(h.dayOfWeek, h);
    return map;
  }, [doctor]);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const feeCents = Math.round(Number(profileForm.feeEgp) * 100);
    if (Number.isNaN(feeCents) || feeCents < 0) {
      toast('Enter a valid consultation fee', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await apiPatch<Doctor>('/doctors/me', {
        specialty: profileForm.specialty.trim(),
        bio: profileForm.bio.trim() || undefined,
        consultationFeeCents: feeCents,
        isAccepting: profileForm.isAccepting,
      });
      setDoctor(updated);
      toast('Profile saved — patients see the changes immediately');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveHour = async (e: FormEvent) => {
    e.preventDefault();
    if (!doctor) return;
    if (hourForm.startTime >= hourForm.endTime) {
      toast('Start time must be before end time', 'error');
      return;
    }
    setSavingHour(true);
    try {
      await apiPost(`/doctors/${doctor.id}/working-hours`, hourForm);
      toast(`${DAY_NAMES[hourForm.dayOfWeek]} hours saved ${hourForm.startTime}–${hourForm.endTime}`);
      void loadAll();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save working hours', 'error');
    } finally {
      setSavingHour(false);
    }
  };

  const actOnBooking = async (booking: Booking, action: 'complete' | 'no-show') => {
    setBusyId(booking.id);
    try {
      await apiPatch(`/bookings/${booking.id}/${action}`);
      toast(action === 'complete' ? 'Appointment marked completed' : 'Marked as no-show');
      void loadAll();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (!user) return <Spinner label="Checking your session…" />;

  const upcoming = bookings.filter((b) => b.status === 'CONFIRMED');

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">Doctor dashboard</p>
      <h1 className="font-display mt-2 text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">
        {doctor?.user.fullName ?? 'My practice'}
      </h1>
      {doctor ? (
        <p className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-400">
          <span>
            {doctor.specialty} · {doctor.clinic.name}
          </span>
          <Stars value={doctor.avgRating ?? 0} size={14} />
          <span>
            {doctor.avgRating ? doctor.avgRating.toFixed(1) : '—'} ({doctor.reviewsCount ?? 0} reviews)
          </span>
        </p>
      ) : null}

      {loading ? (
        <Spinner label="Loading your practice…" />
      ) : error ? (
        <div className="mt-8">
          <EmptyState
            title="Couldn’t load dashboard"
            body={error}
            action={
              <Button variant="ghost" onClick={() => void loadAll()}>
                Retry
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {/* Appointments */}
            <section aria-labelledby="appt-heading">
              <h2 id="appt-heading" className="font-display text-2xl font-semibold uppercase tracking-wide text-white">
                Appointments <span className="text-base text-zinc-500">({upcoming.length} upcoming)</span>
              </h2>
              {bookings.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No appointments yet" body="Bookings patients make with you appear here in real time." />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {bookings.map((booking) => (
                    <BookingCard key={booking.id} booking={booking}>
                      {booking.status === 'CONFIRMED' ? (
                        <div className="flex flex-wrap gap-2">
                          <Button loading={busyId === booking.id} onClick={() => void actOnBooking(booking, 'complete')}>
                            Mark completed
                          </Button>
                          <Button variant="ghost" loading={busyId === booking.id} onClick={() => void actOnBooking(booking, 'no-show')}>
                            Mark no-show
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm text-zinc-500">
                          {booking.status === 'COMPLETED'
                            ? 'Visit completed — the patient can now leave a review.'
                            : 'This appointment is closed.'}
                        </p>
                      )}
                    </BookingCard>
                  ))}
                </div>
              )}
            </section>

            {/* Reviews */}
            <section aria-labelledby="reviews-heading" className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 id="reviews-heading" className="font-display text-xl font-semibold uppercase tracking-wide text-white">
                Recent reviews
              </h2>
              {reviews.length === 0 ? (
                <p className="mt-3 text-sm text-zinc-500">No reviews yet. Completed visits unlock patient reviews.</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {reviews.map((r) => (
                    <li key={r.id} className="border-b border-white/8 pb-4 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-3">
                        <Stars value={r.rating} size={14} />
                        <span className="text-xs text-zinc-600">{r.patient?.fullName ?? 'Patient'}</span>
                      </div>
                      {r.comment ? <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">“{r.comment}”</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="space-y-6 lg:col-span-4">
            <NotificationsPanel onLiveEvent={() => void loadAll()} />

            {/* Profile */}
            <form onSubmit={saveProfile} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">Public profile</h2>
              <div className="mt-4 space-y-4">
                <div>
                  <FieldLabel htmlFor="d-spec">Specialty</FieldLabel>
                  <input id="d-spec" value={profileForm.specialty} onChange={(e) => setProfileForm((p) => ({ ...p, specialty: e.target.value }))} className={inputCls} required />
                </div>
                <div>
                  <FieldLabel htmlFor="d-fee">Consultation fee (EGP)</FieldLabel>
                  <input id="d-fee" type="number" min="0" step="1" value={profileForm.feeEgp} onChange={(e) => setProfileForm((p) => ({ ...p, feeEgp: e.target.value }))} className={inputCls} required />
                </div>
                <div>
                  <FieldLabel htmlFor="d-bio">Bio</FieldLabel>
                  <textarea
                    id="d-bio"
                    value={profileForm.bio}
                    onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                    rows={3}
                    placeholder="Experience, focus areas…"
                    className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-300/60 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profileForm.isAccepting}
                  onClick={() => setProfileForm((p) => ({ ...p, isAccepting: !p.isAccepting }))}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-between rounded-xl border px-3.5 text-sm transition',
                    profileForm.isAccepting ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' : 'border-white/15 text-zinc-400',
                  )}
                >
                  <span>Accepting bookings</span>
                  <span className={cn('mono text-[11px] uppercase tracking-widest', profileForm.isAccepting ? 'text-emerald-300' : 'text-zinc-500')}>
                    {profileForm.isAccepting ? 'On' : 'Off'}
                  </span>
                </button>
                <Button type="submit" loading={savingProfile} className="w-full">
                  Save profile
                </Button>
              </div>
            </form>

            {/* Working hours */}
            <form onSubmit={saveHour} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">Working hours</h2>
              <ul className="mt-4 space-y-1.5 text-sm">
                {DAY_NAMES.map((name, day) => {
                  const wh = hoursByDay.get(day);
                  return (
                    <li key={name} className="flex items-center justify-between rounded-lg px-2 py-1.5 odd:bg-white/4">
                      <span className={wh ? 'text-zinc-200' : 'text-zinc-600'}>{name}</span>
                      <span className="mono text-xs text-zinc-400">{wh ? `${wh.startTime} – ${wh.endTime}` : 'Off'}</span>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
                <div>
                  <FieldLabel htmlFor="wh-day">Day</FieldLabel>
                  <select id="wh-day" value={hourForm.dayOfWeek} onChange={(e) => setHourForm((h) => ({ ...h, dayOfWeek: Number(e.target.value) }))} className={inputCls}>
                    {DAY_NAMES.map((name, day) => (
                      <option key={name} value={day} className="bg-zinc-950">
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="wh-start">Start</FieldLabel>
                    <input id="wh-start" type="time" value={hourForm.startTime} onChange={(e) => setHourForm((h) => ({ ...h, startTime: e.target.value }))} className={inputCls} required />
                  </div>
                  <div>
                    <FieldLabel htmlFor="wh-end">End</FieldLabel>
                    <input id="wh-end" type="time" value={hourForm.endTime} onChange={(e) => setHourForm((h) => ({ ...h, endTime: e.target.value }))} className={inputCls} required />
                  </div>
                </div>
                <Button type="submit" loading={savingHour} variant="ghost" className="w-full">
                  Set {DAY_NAMES[hourForm.dayOfWeek]} hours
                </Button>
                <p className="text-xs text-zinc-600">Saving a day replaces its previous hours. Slots are generated inside these windows.</p>
              </div>
            </form>

            {doctor ? (
              <p className="text-xs text-zinc-600">
                Consultation fee shown to patients: <span className="text-zinc-300">{formatMoney(doctor.consultationFeeCents)}</span>
              </p>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}
