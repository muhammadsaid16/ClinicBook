'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CheckCircle,
  Clock,
  CreditCard,
  MapPin,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  ApiError,
  apiGet,
  apiPost,
  formatDateTime,
  formatMoney,
  formatTime,
  type Booking,
  type Doctor,
  type MedicalService,
  type Paginated,
  type Payment,
  type Review,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/toast';
import { Button, EmptyState, FieldLabel, Spinner, Stars, inputCls } from '@/components/ui';
import { cn } from '@/lib/utils';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function DoctorDetailPage() {
  const params = useParams<{ id: string }>();
  const doctorId = params.id;
  const router = useRouter();
  const { user } = useAuth();
  const { toast } = useToast();

  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [services, setServices] = useState<MedicalService[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState(todayISO());
  const [serviceId, setServiceId] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const [booking, setBooking] = useState<Booking | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [payBusy, setPayBusy] = useState(false);

  const loadDoctor = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const doc = await apiGet<Doctor>(`/doctors/${doctorId}`);
      setDoctor(doc);
      const serviceListRes = await apiGet<Paginated<MedicalService>>(`/clinics/${doc.clinicId}/services`).catch(
        () => ({ items: [] as MedicalService[], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } }),
      );
      const serviceList = serviceListRes.items;
      const [reviewList] = await Promise.all([
        apiGet<PaginatedReviews>(`/doctors/${doctorId}/reviews?limit=10`)
          .then((r) => r.items)
          .catch(() => [] as Review[]),
      ]);
      setServices(serviceList.filter((s) => s.isActive));
      setReviews(reviewList);
      setServiceId((prev) => prev || serviceList.find((s) => s.isActive)?.id || '');
    } catch {
      setError('Could not load this doctor. They may have been removed.');
    } finally {
      setLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    void loadDoctor();
  }, [loadDoctor]);

  const loadSlots = useCallback(async () => {
    if (!doctor) return;
    setSlotsLoading(true);
    try {
      const qs = serviceId ? `date=${date}&serviceId=${serviceId}` : `date=${date}`;
      const res = await apiGet<{ slots: string[]; isAccepting: boolean }>(`/doctors/${doctorId}/availability?${qs}`);
      setSlots(res.slots);
      setSelectedSlot((prev) => (prev && res.slots.includes(prev) ? prev : null));
    } catch {
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [doctor, doctorId, date, serviceId]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const selectedService = useMemo(() => services.find((s) => s.id === serviceId), [services, serviceId]);

  const workingHoursByDay = useMemo(() => {
    const map = new Map<number, { startTime: string; endTime: string }>();
    for (const h of doctor?.workingHours ?? []) map.set(h.dayOfWeek, h);
    return map;
  }, [doctor]);

  const createBooking = async () => {
    if (!selectedSlot || !serviceId) return;
    if (!user) {
      toast('Log in as a patient to book this slot', 'info');
      router.push('/login');
      return;
    }
    if (user.role !== 'PATIENT') {
      toast('Only patient accounts can book appointments', 'error');
      return;
    }
    setBookingBusy(true);
    try {
      const created = await apiPost<Booking>('/bookings', {
        doctorId,
        serviceId,
        startAt: selectedSlot,
        notes: notes.trim() || undefined,
      });
      setBooking(created);
      toast('Appointment booked — pay to confirm it');
      void loadSlots();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast('That slot was just taken — pick another one', 'error');
        void loadSlots();
        setSelectedSlot(null);
      } else {
        toast(err instanceof ApiError ? err.message : 'Booking failed', 'error');
      }
    } finally {
      setBookingBusy(false);
    }
  };

  const payNow = async () => {
    if (!booking) return;
    setPayBusy(true);
    try {
      const intent = booking.payment ?? (await apiPost<Payment>(`/payments/bookings/${booking.id}/intent`));
      setPayment(intent);
      const paid = await apiPost<Payment>(`/payments/${intent.id}/simulate-success`);
      setPayment(paid);
      setBooking((prev) => (prev ? { ...prev, paymentStatus: 'PAID', payment: paid } : prev));
      toast('Payment successful — see you at your visit');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Payment failed', 'error');
    } finally {
      setPayBusy(false);
    }
  };

  if (loading) return <Spinner label="Loading doctor profile…" />;
  if (error || !doctor) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          title="Doctor not found"
          body={error ?? undefined}
          action={
            <Link href="/doctors" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-cyan-300">
              <ArrowLeft className="size-4" aria-hidden /> Back to doctors
            </Link>
          }
        />
      </div>
    );
  }

  const initials = doctor.user.fullName.replace(/^Dr\.?\s*/i, '').split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link href="/doctors" className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition hover:text-white">
        <ArrowLeft className="size-4" aria-hidden /> All doctors
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        {/* Left: profile */}
        <div className="lg:col-span-5">
          <div className="animate-rise rounded-3xl border border-white/12 bg-zinc-950 p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <span className="font-display flex size-20 shrink-0 items-center justify-center rounded-3xl bg-white text-2xl font-bold text-black" aria-hidden>
                {initials}
              </span>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold leading-tight text-white">{doctor.user.fullName}</h1>
                <p className="mono mt-1 text-[11px] uppercase tracking-[0.2em] text-cyan-300">{doctor.specialty}</p>
                <div className="mt-2 flex items-center gap-2">
                  <Stars value={doctor.avgRating ?? 0} />
                  <span className="text-sm text-zinc-400">
                    {doctor.avgRating ? doctor.avgRating.toFixed(1) : 'No ratings yet'} ({doctor.reviewsCount ?? 0} reviews)
                  </span>
                </div>
              </div>
            </div>

            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-zinc-300">
                <MapPin className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
                <span>
                  {doctor.clinic.name} — {doctor.clinic.address}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Clock className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
                <span>Consultation fee {formatMoney(doctor.consultationFeeCents)}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <CalendarCheck className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
                <span>{doctor.isAccepting ? 'Accepting new bookings' : 'Not accepting bookings right now'}</span>
              </div>
            </dl>

            {doctor.bio ? <p className="mt-5 text-sm leading-relaxed text-zinc-400">{doctor.bio}</p> : null}

            <div className="mt-6 border-t border-white/10 pt-5">
              <h2 className="mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">Working hours (UTC)</h2>
              <ul className="mt-3 space-y-1.5 text-sm">
                {DAY_NAMES.map((name, day) => {
                  const wh = workingHoursByDay.get(day);
                  return (
                    <li key={name} className="flex items-center justify-between rounded-lg px-2 py-1.5 odd:bg-white/4">
                      <span className={wh ? 'text-zinc-200' : 'text-zinc-600'}>{name}</span>
                      <span className="mono text-xs text-zinc-400">{wh ? `${wh.startTime} – ${wh.endTime}` : 'Off'}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-6 border-t border-white/10 pt-5">
              <h2 className="mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">Services offered</h2>
              {services.length === 0 ? (
                <p className="mt-3 text-sm text-zinc-500">No services listed for this clinic yet.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {services.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3.5 py-2.5 text-sm">
                      <span>
                        <span className="font-medium text-zinc-100">{s.name}</span>{' '}
                        <span className="text-zinc-500">· {s.durationMinutes} min</span>
                      </span>
                      <span className="font-semibold text-white">{formatMoney(s.priceCents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Reviews */}
          <div className="mt-6 rounded-3xl border border-white/12 bg-zinc-950 p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-white">Patient reviews</h2>
            {reviews.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">No reviews yet — reviews unlock after a completed visit.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {reviews.map((r) => (
                  <li key={r.id} className="border-b border-white/8 pb-4 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <Stars value={r.rating} size={14} />
                      <span className="mono text-[10px] uppercase tracking-widest text-zinc-600">{formatDateTime(r.createdAt)}</span>
                    </div>
                    {r.comment ? <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">“{r.comment}”</p> : null}
                    <p className="mt-1 text-xs text-zinc-600">— {r.patient?.fullName ?? 'Verified patient'}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right: booking panel */}
        <div className="lg:col-span-7">
          {booking ? (
            <div className="animate-rise rounded-3xl border border-emerald-400/30 bg-zinc-950 p-6 sm:p-8" role="status">
              <p className="flex items-center gap-2 text-emerald-300">
                <CheckCircle weight="fill" className="size-6" aria-hidden />
                <span className="font-display text-2xl font-semibold uppercase tracking-wide text-white">Booked</span>
              </p>
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">When</dt>
                  <dd className="mt-1 text-zinc-100">{formatDateTime(booking.startAt)}</dd>
                </div>
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">Service</dt>
                  <dd className="mt-1 text-zinc-100">{booking.service?.name ?? selectedService?.name}</dd>
                </div>
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">Amount due</dt>
                  <dd className="mt-1 text-zinc-100">{formatMoney(payment?.amountCents ?? booking.service?.priceCents ?? 0)}</dd>
                </div>
                <div>
                  <dt className="mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">Payment</dt>
                  <dd className="mt-1 text-zinc-100">{booking.paymentStatus === 'PAID' ? 'Paid ✓' : 'Awaiting payment'}</dd>
                </div>
              </dl>

              {booking.paymentStatus !== 'PAID' ? (
                <div className="mt-6 rounded-2xl border border-white/12 bg-black/60 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <CreditCard className="size-5 text-cyan-300" aria-hidden /> Demo checkout
                  </p>
                  <p className="mt-1 text-sm text-zinc-500">
                    This build uses a mock provider. “Pay now” runs the full intent → webhook-style confirmation flow locally.
                  </p>
                  <Button className="mt-4" loading={payBusy} onClick={() => void payNow()}>
                    Pay {formatMoney(payment?.amountCents ?? booking.service?.priceCents ?? 0)} now
                  </Button>
                </div>
              ) : (
                <p className="mt-6 flex items-center gap-2 text-sm text-emerald-300">
                  <CheckCircle weight="fill" className="size-5" aria-hidden /> Payment confirmed. A reminder arrives 24h before your visit.
                </p>
              )}

              <Link href="/dashboard" className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-cyan-200 transition hover:text-cyan-100">
                Go to my dashboard <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="animate-rise rounded-3xl border border-white/12 bg-zinc-950 p-6 sm:p-8" style={{ animationDelay: '80ms' }}>
              <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-white">Book a visit</h2>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel htmlFor="service">Service</FieldLabel>
                  <select
                    id="service"
                    value={serviceId}
                    onChange={(e) => {
                      setServiceId(e.target.value);
                      setSelectedSlot(null);
                    }}
                    className={inputCls}
                    disabled={services.length === 0}
                  >
                    {services.length === 0 ? <option value="">No services available</option> : null}
                    {services.map((s) => (
                      <option key={s.id} value={s.id} className="bg-zinc-950">
                        {s.name} · {s.durationMinutes} min · {formatMoney(s.priceCents)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="date">Date (UTC)</FieldLabel>
                  <input
                    id="date"
                    type="date"
                    value={date}
                    min={todayISO()}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setSelectedSlot(null);
                    }}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between">
                  <p className="mono text-[11px] uppercase tracking-[0.2em] text-zinc-400" id="slots-label">
                    Available slots
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadSlots()}
                    className="text-xs font-medium text-cyan-200 transition hover:text-cyan-100"
                  >
                    Refresh
                  </button>
                </div>
                {!doctor.isAccepting ? (
                  <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-3 text-sm text-amber-200" role="status">
                    <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden />
                    This doctor is not accepting bookings right now.
                  </p>
                ) : slotsLoading ? (
                  <p className="py-6 text-sm text-zinc-500" role="status">Checking availability…</p>
                ) : slots.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-zinc-400" role="status">
                    No open slots on this date. Try another day — weekends depend on the doctor’s working hours.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4" role="group" aria-labelledby="slots-label">
                    {slots.map((slot) => {
                      const active = selectedSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSlot(slot)}
                          aria-pressed={active}
                          className={cn(
                            'mono min-h-11 rounded-xl border px-2 text-sm transition',
                            active
                              ? 'border-cyan-300 bg-cyan-300 font-bold text-black'
                              : 'border-white/15 text-zinc-200 hover:border-cyan-300/60 hover:text-cyan-200',
                          )}
                        >
                          {formatTime(slot)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="mt-5">
                <FieldLabel htmlFor="notes">Notes for the doctor (optional)</FieldLabel>
                <textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Symptoms, questions, anything relevant…"
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 transition focus:border-cyan-300/60 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-zinc-400" aria-live="polite">
                  {selectedSlot ? (
                    <>
                      Selected: <span className="font-semibold text-white">{formatDateTime(selectedSlot)}</span>
                      {selectedService ? (
                        <>
                          {' '}· {formatMoney(selectedService.priceCents)}
                        </>
                      ) : null}
                    </>
                  ) : (
                    'Pick a slot to continue'
                  )}
                </p>
                <Button
                  loading={bookingBusy}
                  disabled={!selectedSlot || !serviceId || !doctor.isAccepting}
                  onClick={() => void createBooking()}
                  className="shrink-0"
                >
                  <CalendarCheck className="size-4" aria-hidden /> Confirm booking
                </Button>
              </div>
              <p className="mt-3 text-xs text-zinc-600">Free cancellation up to 24 hours before your visit. Times shown in UTC.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface PaginatedReviews {
  items: Review[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
