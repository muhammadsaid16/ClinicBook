'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react';
import { apiGet, type Clinic, type Doctor, type Paginated } from '@/lib/api';
import { DoctorCard } from '@/components/doctor-card';
import { Button, EmptyState, FieldLabel, Spinner, inputCls } from '@/components/ui';

function DoctorsPageInner() {
  const searchParams = useSearchParams();
  const [specialty, setSpecialty] = useState(searchParams.get('specialty') ?? '');
  const [clinicId, setClinicId] = useState(searchParams.get('clinicId') ?? '');
  const [page, setPage] = useState(1);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [result, setResult] = useState<Paginated<Doctor> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<Paginated<Clinic>>('/clinics?limit=100')
      .then((res) => setClinics(res.items))
      .catch(() => setClinics([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '9' });
      if (specialty.trim()) params.set('specialty', specialty.trim());
      if (clinicId) params.set('clinicId', clinicId);
      const res = await apiGet<Paginated<Doctor>>(`/doctors?${params}`);
      setResult(res);
    } catch {
      setError('Could not load doctors. Is the API running on port 3000?');
    } finally {
      setLoading(false);
    }
  }, [page, specialty, clinicId]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyFilters = () => setPage(1);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <p className="mono text-[11px] uppercase tracking-[0.22em] text-cyan-300">Directory</p>
      <h1 className="font-display mt-2 text-5xl font-bold uppercase tracking-tight text-white sm:text-6xl">
        Find a doctor
      </h1>

      <form
        className="mt-8 grid gap-4 rounded-2xl border border-white/12 bg-zinc-950 p-4 sm:grid-cols-3 sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters();
        }}
        role="search"
      >
        <div>
          <FieldLabel htmlFor="spec">Specialty</FieldLabel>
          <input
            id="spec"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            placeholder="e.g. Dentistry"
            className={inputCls}
          />
        </div>
        <div>
          <FieldLabel htmlFor="clinic">Clinic</FieldLabel>
          <select id="clinic" value={clinicId} onChange={(e) => setClinicId(e.target.value)} className={inputCls}>
            <option value="">All clinics</option>
            {clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id} className="bg-zinc-950">
                {clinic.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <Button type="submit" className="w-full" loading={loading}>
            Search doctors
          </Button>
        </div>
      </form>

      {loading ? (
        <Spinner label="Loading doctors…" />
      ) : error ? (
        <div className="mt-8">
          <EmptyState
            title="Couldn’t load doctors"
            body={error}
            action={
              <Button variant="ghost" onClick={() => void load()}>
                Retry
              </Button>
            }
          />
        </div>
      ) : result && result.items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No doctors match"
            body="Try a different specialty or clear the clinic filter."
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  setSpecialty('');
                  setClinicId('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : result ? (
        <>
          <p className="mt-8 text-sm text-zinc-400" aria-live="polite">
            <span className="font-semibold text-white">{result.meta.total}</span> doctor(s) found
            {specialty.trim() ? (
              <>
                {' '}
                for “<span className="text-cyan-200">{specialty.trim()}</span>”
              </>
            ) : null}
          </p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {result.items.map((doctor) => (
              <DoctorCard key={doctor.id} doctor={doctor} />
            ))}
          </div>

          <div className="mt-10 flex items-center justify-between">
            <Button
              variant="ghost"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ArrowLeft className="size-4" aria-hidden /> Previous
            </Button>
            <p className="mono text-xs uppercase tracking-widest text-zinc-500">
              Page {result.meta.page} / {result.meta.totalPages}
            </p>
            <Button
              variant="ghost"
              disabled={page >= result.meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function DoctorsPage() {
  return (
    <Suspense fallback={<Spinner label="Loading doctors…" />}>
      <DoctorsPageInner />
    </Suspense>
  );
}
