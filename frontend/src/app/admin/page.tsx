'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Buildings, CalendarBlank, Money, Stethoscope, Users } from '@phosphor-icons/react';
import { ApiError, apiGet, apiPost, formatMoney, type AdminStats, type Clinic, type Paginated } from '@/lib/api';
import { useRequireRole } from '@/lib/use-require-role';
import { useToast } from '@/components/toast';
import { Button, EmptyState, FieldLabel, Spinner, inputCls } from '@/components/ui';

export default function AdminDashboardPage() {
  const user = useRequireRole(['ADMIN']);
  const { toast } = useToast();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clinicForm, setClinicForm] = useState({ name: '', address: '', phone: '', email: '' });
  const [doctorForm, setDoctorForm] = useState({
    clinicId: '',
    email: '',
    fullName: '',
    password: '',
    phone: '',
    specialty: '',
    feeEgp: '',
    bio: '',
  });
  const [serviceForm, setServiceForm] = useState({ clinicId: '', name: '', description: '', durationMinutes: '30', priceEgp: '' });
  const [busy, setBusy] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [statsRes, clinicRes] = await Promise.all([
        apiGet<AdminStats>('/admin/stats'),
        apiGet<Paginated<Clinic>>('/clinics?limit=100'),
      ]);
      setStats(statsRes);
      setClinics(clinicRes.items);
      setDoctorForm((p) => ({ ...p, clinicId: p.clinicId || clinicRes.items[0]?.id || '' }));
      setServiceForm((p) => ({ ...p, clinicId: p.clinicId || clinicRes.items[0]?.id || '' }));
    } catch {
      setError('Could not load admin data. Is the API running?');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const createClinic = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('clinic');
    try {
      await apiPost('/clinics', {
        name: clinicForm.name.trim(),
        address: clinicForm.address.trim(),
        phone: clinicForm.phone.trim() || undefined,
        email: clinicForm.email.trim() || undefined,
      });
      toast('Clinic created');
      setClinicForm({ name: '', address: '', phone: '', email: '' });
      void loadAll();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not create clinic', 'error');
    } finally {
      setBusy(null);
    }
  };

  const createDoctor = async (e: FormEvent) => {
    e.preventDefault();
    if (!doctorForm.clinicId) {
      toast('Create a clinic first', 'error');
      return;
    }
    const feeCents = Math.round(Number(doctorForm.feeEgp) * 100);
    if (Number.isNaN(feeCents) || feeCents < 0) {
      toast('Enter a valid consultation fee', 'error');
      return;
    }
    setBusy('doctor');
    try {
      await apiPost(`/clinics/${doctorForm.clinicId}/doctors`, {
        email: doctorForm.email.trim(),
        fullName: doctorForm.fullName.trim(),
        password: doctorForm.password,
        phone: doctorForm.phone.trim() || undefined,
        specialty: doctorForm.specialty.trim(),
        consultationFeeCents: feeCents,
        bio: doctorForm.bio.trim() || undefined,
      });
      toast('Doctor account created — share the credentials with them');
      setDoctorForm((p) => ({ ...p, email: '', fullName: '', password: '', phone: '', specialty: '', feeEgp: '', bio: '' }));
      void loadAll();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not create doctor', 'error');
    } finally {
      setBusy(null);
    }
  };

  const createService = async (e: FormEvent) => {
    e.preventDefault();
    if (!serviceForm.clinicId) {
      toast('Create a clinic first', 'error');
      return;
    }
    const priceCents = Math.round(Number(serviceForm.priceEgp) * 100);
    const duration = Number(serviceForm.durationMinutes);
    if (Number.isNaN(priceCents) || priceCents < 0 || Number.isNaN(duration) || duration < 5) {
      toast('Enter a valid price and a duration of at least 5 minutes', 'error');
      return;
    }
    setBusy('service');
    try {
      await apiPost(`/clinics/${serviceForm.clinicId}/services`, {
        name: serviceForm.name.trim(),
        description: serviceForm.description.trim() || undefined,
        durationMinutes: duration,
        priceCents,
      });
      toast('Service created — patients can book it now');
      setServiceForm((p) => ({ ...p, name: '', description: '', durationMinutes: '30', priceEgp: '' }));
      void loadAll();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not create service', 'error');
    } finally {
      setBusy(null);
    }
  };

  if (!user) return <Spinner label="Checking your session…" />;

  const maxStatusCount = stats ? Math.max(1, ...Object.values(stats.bookingsByStatus)) : 1;

  const statCards = stats
    ? [
        { icon: Users, label: 'Users', value: String(stats.users) },
        { icon: Stethoscope, label: 'Doctors', value: String(stats.doctors) },
        { icon: Buildings, label: 'Clinics', value: String(stats.clinics) },
        { icon: CalendarBlank, label: 'Bookings', value: String(stats.bookingsTotal) },
        { icon: CalendarBlank, label: 'Upcoming', value: String(stats.upcomingBookings) },
        { icon: Money, label: 'Revenue', value: formatMoney(stats.revenueCents) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">Admin console</p>
      <h1 className="font-display mt-2 text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">Platform overview</h1>

      {loading ? (
        <Spinner label="Loading admin data…" />
      ) : error ? (
        <div className="mt-8">
          <EmptyState
            title="Couldn’t load stats"
            body={error}
            action={
              <Button variant="ghost" onClick={() => void loadAll()}>
                Retry
              </Button>
            }
          />
        </div>
      ) : stats ? (
        <>
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
            {statCards.map((card) => (
              <div key={card.label} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
                <card.icon className="size-6 text-cyan-300" aria-hidden />
                <p className="font-display mt-3 text-3xl font-bold text-white">{card.value}</p>
                <p className="mono mt-1 text-[10px] uppercase tracking-[0.2em] text-zinc-500">{card.label}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-white/12 bg-zinc-950 p-5">
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">Bookings by status</h2>
            {Object.keys(stats.bookingsByStatus).length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">No bookings yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {Object.entries(stats.bookingsByStatus).map(([status, count]) => (
                  <li key={status} className="grid grid-cols-12 items-center gap-3 text-sm">
                    <span className="mono col-span-3 text-[11px] uppercase tracking-widest text-zinc-400 sm:col-span-2">{status.replace('_', ' ')}</span>
                    <span className="col-span-7 h-2.5 overflow-hidden rounded-full bg-white/8 sm:col-span-8">
                      <span
                        className="block h-full rounded-full bg-cyan-300 transition-all duration-500"
                        style={{ width: `${Math.max(4, (count / maxStatusCount) * 100)}%` }}
                      />
                    </span>
                    <span className="col-span-2 text-right font-semibold text-white">{count}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-zinc-600">
              {stats.paidPaymentsCount} paid payment(s) · revenue counted from PAID payments only.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {/* Create clinic */}
            <form onSubmit={createClinic} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">New clinic</h2>
              <div className="mt-4 space-y-4">
                <div>
                  <FieldLabel htmlFor="ac-name">Name</FieldLabel>
                  <input id="ac-name" required value={clinicForm.name} onChange={(e) => setClinicForm((p) => ({ ...p, name: e.target.value }))} className={inputCls} placeholder="Smile Dental Center" />
                </div>
                <div>
                  <FieldLabel htmlFor="ac-address">Address</FieldLabel>
                  <input id="ac-address" required value={clinicForm.address} onChange={(e) => setClinicForm((p) => ({ ...p, address: e.target.value }))} className={inputCls} placeholder="12 Tahrir St, Cairo" />
                </div>
                <div>
                  <FieldLabel htmlFor="ac-phone">Phone (optional)</FieldLabel>
                  <input id="ac-phone" value={clinicForm.phone} onChange={(e) => setClinicForm((p) => ({ ...p, phone: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="ac-email">Email (optional)</FieldLabel>
                  <input id="ac-email" type="email" value={clinicForm.email} onChange={(e) => setClinicForm((p) => ({ ...p, email: e.target.value }))} className={inputCls} />
                </div>
                <Button type="submit" loading={busy === 'clinic'} className="w-full">
                  Create clinic
                </Button>
              </div>
              {clinics.length > 0 ? (
                <ul className="mt-5 space-y-1.5 border-t border-white/10 pt-4 text-sm text-zinc-400">
                  {clinics.map((c) => (
                    <li key={c.id}>
                      <span className="text-zinc-200">{c.name}</span> — {c.address}
                    </li>
                  ))}
                </ul>
              ) : null}
            </form>

            {/* Create doctor */}
            <form onSubmit={createDoctor} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">New doctor</h2>
              <div className="mt-4 space-y-4">
                <div>
                  <FieldLabel htmlFor="ad-clinic">Clinic</FieldLabel>
                  <select id="ad-clinic" value={doctorForm.clinicId} onChange={(e) => setDoctorForm((p) => ({ ...p, clinicId: e.target.value }))} className={inputCls} disabled={clinics.length === 0}>
                    {clinics.length === 0 ? <option value="">No clinics yet</option> : null}
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id} className="bg-zinc-950">
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="ad-name">Full name</FieldLabel>
                  <input id="ad-name" required value={doctorForm.fullName} onChange={(e) => setDoctorForm((p) => ({ ...p, fullName: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="ad-email">Login email</FieldLabel>
                  <input id="ad-email" type="email" required value={doctorForm.email} onChange={(e) => setDoctorForm((p) => ({ ...p, email: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <FieldLabel htmlFor="ad-pass">Password</FieldLabel>
                  <input id="ad-pass" type="password" required minLength={8} value={doctorForm.password} onChange={(e) => setDoctorForm((p) => ({ ...p, password: e.target.value }))} className={inputCls} placeholder="At least 8 characters" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="ad-spec">Specialty</FieldLabel>
                    <input id="ad-spec" required value={doctorForm.specialty} onChange={(e) => setDoctorForm((p) => ({ ...p, specialty: e.target.value }))} className={inputCls} placeholder="Dentistry" />
                  </div>
                  <div>
                    <FieldLabel htmlFor="ad-fee">Fee (EGP)</FieldLabel>
                    <input id="ad-fee" type="number" min="0" step="1" required value={doctorForm.feeEgp} onChange={(e) => setDoctorForm((p) => ({ ...p, feeEgp: e.target.value }))} className={inputCls} placeholder="300" />
                  </div>
                </div>
                <Button type="submit" loading={busy === 'doctor'} className="w-full">
                  Create doctor account
                </Button>
              </div>
            </form>

            {/* Create service */}
            <form onSubmit={createService} className="rounded-2xl border border-white/12 bg-zinc-950 p-5">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">New service</h2>
              <div className="mt-4 space-y-4">
                <div>
                  <FieldLabel htmlFor="as-clinic">Clinic</FieldLabel>
                  <select id="as-clinic" value={serviceForm.clinicId} onChange={(e) => setServiceForm((p) => ({ ...p, clinicId: e.target.value }))} className={inputCls} disabled={clinics.length === 0}>
                    {clinics.length === 0 ? <option value="">No clinics yet</option> : null}
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id} className="bg-zinc-950">
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="as-name">Service name</FieldLabel>
                  <input id="as-name" required value={serviceForm.name} onChange={(e) => setServiceForm((p) => ({ ...p, name: e.target.value }))} className={inputCls} placeholder="Teeth cleaning" />
                </div>
                <div>
                  <FieldLabel htmlFor="as-desc">Description (optional)</FieldLabel>
                  <input id="as-desc" value={serviceForm.description} onChange={(e) => setServiceForm((p) => ({ ...p, description: e.target.value }))} className={inputCls} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel htmlFor="as-dur">Duration (min)</FieldLabel>
                    <input id="as-dur" type="number" min="5" max="480" required value={serviceForm.durationMinutes} onChange={(e) => setServiceForm((p) => ({ ...p, durationMinutes: e.target.value }))} className={inputCls} />
                  </div>
                  <div>
                    <FieldLabel htmlFor="as-price">Price (EGP)</FieldLabel>
                    <input id="as-price" type="number" min="0" step="1" required value={serviceForm.priceEgp} onChange={(e) => setServiceForm((p) => ({ ...p, priceEgp: e.target.value }))} className={inputCls} placeholder="400" />
                  </div>
                </div>
                <Button type="submit" loading={busy === 'service'} className="w-full">
                  Create service
                </Button>
                <p className="text-xs text-zinc-600">Service duration drives the slot grid patients see for this clinic’s doctors.</p>
              </div>
            </form>
          </div>
        </>
      ) : null}
    </div>
  );
}
