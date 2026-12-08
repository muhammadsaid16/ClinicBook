'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CreditCard, Star } from '@phosphor-icons/react';
import { ApiError, apiGet, apiPatch, apiPost, formatMoney, type Booking, type Paginated, type Payment } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useRequireRole } from '@/lib/use-require-role';
import { useToast } from '@/components/toast';
import { BookingCard } from '@/components/booking-card';
import { NotificationsPanel } from '@/components/notifications-panel';
import { Button, EmptyState, FieldLabel, Spinner, inputCls } from '@/components/ui';
import { cn } from '@/lib/utils';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'CONFIRMED', label: 'Upcoming' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'NO_SHOW', label: 'No-show' },
] as const;

export default function PatientDashboardPage() {
  const user = useRequireRole(['PATIENT']);
  const { toast } = useToast();
  const { setUser } = useAuth();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [filter, setFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; comment: string }>>({});
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(new Set());

  const [profile, setProfile] = useState({ fullName: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (user) setProfile({ fullName: user.fullName, phone: user.phone ?? '' });
  }, [user]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const qs = filter ? `?status=${filter}&limit=50` : '?limit=50';
      const res = await apiGet<Paginated<Booking>>(`/bookings/mine${qs}`);
      setBookings(res.items);
    } catch {
      setError('Could not load your appointments. Is the API running?');
    } finally {
      setLoading(false);
    }
  }, [user, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const cancelBooking = async (booking: Booking) => {
    setBusyId(booking.id);
    try {
      await apiPatch(`/bookings/${booking.id}/cancel`, {});
      toast('Appointment cancelled. Any payment has been refunded.');
      setConfirmCancelId(null);
      void load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not cancel this appointment', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const payBooking = async (booking: Booking) => {
    setBusyId(booking.id);
    try {
      const intent = booking.payment ?? (await apiPost<Payment>(`/payments/bookings/${booking.id}/intent`));
      await apiPost(`/payments/${intent.id}/simulate-success`);
      toast('Payment successful');
      void load();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Payment failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const submitReview = async (booking: Booking) => {
    const draft = reviewDrafts[booking.id] ?? { rating: 5, comment: '' };
    setBusyId(booking.id);
    try {
      await apiPost('/reviews', { bookingId: booking.id, rating: draft.rating, comment: draft.comment.trim() || undefined });
      setReviewedIds((prev) => new Set(prev).add(booking.id));
      toast('Thanks — your review is live on the doctor’s profile');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setReviewedIds((prev) => new Set(prev).add(booking.id));
        toast('You already reviewed this visit', 'info');
      } else {
        toast(err instanceof ApiError ? err.message : 'Could not submit review', 'error');
      }
    } finally {
      setBusyId(null);
    }
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await apiPatch<typeof user>('/users/me', {
        fullName: profile.fullName.trim(),
        phone: profile.phone.trim() || null,
      });
      if (updated) setUser(updated);
      toast('Profile saved');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  if (!user) return <Spinner label="Checking your session…" />;

  const upcoming = bookings.filter((b) => b.status === 'CONFIRMED').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">Patient dashboard</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">
          Hello, {user.fullName.split(' ')[0]}
        </h1>
        <Link href="/doctors" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-cyan-300">
          Book a visit <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <p className="mt-3 text-sm text-zinc-400" aria-live="polite">
        {upcoming > 0 ? (
          <>
            You have <span className="font-semibold text-white">{upcoming}</span> upcoming appointment(s) in this view.
          </>
        ) : (
          'No upcoming appointments here yet.'
        )}
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Status filter */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter appointments by status">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                aria-pressed={filter === f.value}
                className={cn(
                  'min-h-10 rounded-full border px-4 text-sm font-medium transition',
                  filter === f.value
                    ? 'border-white bg-white text-black'
                    : 'border-white/20 text-zinc-300 hover:border-white/50 hover:text-white',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {loading ? (
            <Spinner label="Loading appointments…" />
          ) : error ? (
            <EmptyState
              title="Couldn’t load appointments"
              body={error}
              action={
                <Button variant="ghost" onClick={() => void load()}>
                  Retry
                </Button>
              }
            />
          ) : bookings.length === 0 ? (
            <EmptyState
              title="Nothing here yet"
              body="When you book a visit it will appear here with payment and cancellation controls."
              action={
                <Link href="/doctors" className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-cyan-300">
                  Find a doctor
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {bookings.map((booking) => {
                const busy = busyId === booking.id;
                const draft = reviewDrafts[booking.id] ?? { rating: 5, comment: '' };
                return (
                  <BookingCard key={booking.id} booking={booking}>
                    <div className="flex flex-wrap items-center gap-2">
                      {booking.status === 'CONFIRMED' && booking.paymentStatus !== 'PAID' ? (
                        <Button loading={busy} onClick={() => void payBooking(booking)}>
                          <CreditCard className="size-4" aria-hidden /> Pay {formatMoney(booking.service?.priceCents ?? 0)}
                        </Button>
                      ) : null}
                      {booking.status === 'CONFIRMED' ? (
                        confirmCancelId === booking.id ? (
                          <>
                            <Button variant="danger" loading={busy} onClick={() => void cancelBooking(booking)}>
                              Yes, cancel it
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmCancelId(null)}>
                              Keep appointment
                            </Button>
                          </>
                        ) : (
                          <Button variant="ghost" onClick={() => setConfirmCancelId(booking.id)}>
                            Cancel appointment
                          </Button>
                        )
                      ) : null}
                      {booking.paymentStatus === 'PAID' && booking.status === 'CONFIRMED' ? (
                        <span className="mono rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-[11px] uppercase tracking-widest text-emerald-300">
                          Paid ✓
                        </span>
                      ) : null}
                    </div>

                    {booking.status === 'COMPLETED' ? (
                      reviewedIds.has(booking.id) ? (
                        <p className="mt-3 text-sm text-emerald-300">Review submitted — thank you.</p>
                      ) : (
                        <form
                          className="mt-4 rounded-xl border border-white/10 bg-black/50 p-4"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void submitReview(booking);
                          }}
                        >
                          <p className="text-sm font-medium text-white">Rate this visit</p>
                          <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Your rating">
                            {[1, 2, 3, 4, 5].map((value) => (
                              <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={draft.rating === value}
                                aria-label={`${value} star${value > 1 ? 's' : ''}`}
                                onClick={() =>
                                  setReviewDrafts((prev) => ({ ...prev, [booking.id]: { ...draft, rating: value } }))
                                }
                                className="flex size-11 items-center justify-center rounded-lg transition hover:bg-white/10"
                              >
                                <Star
                                  weight={value <= draft.rating ? 'fill' : 'regular'}
                                  className={value <= draft.rating ? 'size-6 text-cyan-300' : 'size-6 text-zinc-600'}
                                  aria-hidden
                                />
                              </button>
                            ))}
                          </div>
                          <label htmlFor={`review-${booking.id}`} className="sr-only">
                            Review comment
                          </label>
                          <textarea
                            id={`review-${booking.id}`}
                            value={draft.comment}
                            onChange={(e) =>
                              setReviewDrafts((prev) => ({ ...prev, [booking.id]: { ...draft, comment: e.target.value } }))
                            }
                            rows={2}
                            placeholder="How was the visit? (optional)"
                            className="mt-2 w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-300/60 focus:outline-none"
                          />
                          <Button type="submit" loading={busy} className="mt-3">
                            Submit review
                          </Button>
                        </form>
                      )
                    ) : null}
                  </BookingCard>
                );
              })}
            </div>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <NotificationsPanel onLiveEvent={() => void load()} />

          <form onSubmit={saveProfile} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">Your profile</h2>
            <div className="mt-4 space-y-4">
              <div>
                <FieldLabel htmlFor="pf-name">Full name</FieldLabel>
                <input id="pf-name" value={profile.fullName} onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))} className={inputCls} />
              </div>
              <div>
                <FieldLabel htmlFor="pf-phone">Phone</FieldLabel>
                <input id="pf-phone" type="tel" value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} className={inputCls} placeholder="Optional" />
              </div>
              <p className="text-xs text-zinc-500">
                {user.email} · {user.isEmailVerified ? 'Email verified' : 'Email not verified yet'}
              </p>
              <Button type="submit" loading={savingProfile} className="w-full">
                Save profile
              </Button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}

