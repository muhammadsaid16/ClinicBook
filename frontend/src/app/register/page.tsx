'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import { LogoMark } from '@/components/logo';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Button, FieldLabel, inputCls } from '@/components/ui';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register({
        email: form.email.trim(),
        fullName: form.fullName.trim(),
        password: form.password,
        phone: form.phone.trim() || undefined,
      });
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6 lg:py-20">
      <div className="animate-rise">
        <p className="mono flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-cyan-300">
          <LogoMark className="size-4" /> ClinicBook
        </p>
        <h1 className="font-display mt-3 text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">Create account</h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          Patients book here. Doctor accounts are created by clinic admins.
        </p>
      </div>

      <form onSubmit={onSubmit} className="animate-rise mt-8 space-y-4 rounded-2xl border border-white/12 bg-zinc-950 p-5 sm:p-6" style={{ animationDelay: '80ms' }} noValidate>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
            <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
          </p>
        ) : null}
        <div>
          <FieldLabel htmlFor="fullName">Full name</FieldLabel>
          <input id="fullName" autoComplete="name" required value={form.fullName} onChange={set('fullName')} placeholder="Ahmed Samy" className={inputCls} />
        </div>
        <div>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" className={inputCls} />
        </div>
        <div>
          <FieldLabel htmlFor="phone">Phone (optional)</FieldLabel>
          <input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" className={inputCls} />
        </div>
        <div>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} placeholder="At least 8 characters" className={inputCls} />
        </div>
        <Button type="submit" loading={submitting} className="w-full">
          Create my account
        </Button>
        <p className="text-center text-sm text-zinc-500">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-cyan-200 transition hover:text-cyan-100">
            Log in
          </Link>
        </p>
      </form>
    </div>
  );
}
