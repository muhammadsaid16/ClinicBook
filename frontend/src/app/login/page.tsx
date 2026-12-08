'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import { LogoMark } from '@/components/logo';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Button, FieldLabel, inputCls } from '@/components/ui';

const DEMO_ACCOUNTS = [
  { label: 'Patient', email: 'patient@clinicbook.dev', password: 'Patient123!' },
  { label: 'Doctor', email: 'doctor@clinicbook.dev', password: 'Doctor123!' },
  { label: 'Admin', email: 'admin@clinicbook.dev', password: 'Admin123!' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      router.push(user.role === 'DOCTOR' ? '/doctor' : user.role === 'ADMIN' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed. Check the API is running and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demo: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(demo.email);
    setPassword(demo.password);
    setError(null);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6 lg:py-20">
      <div className="animate-rise">
        <p className="mono flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-cyan-300">
          <LogoMark className="size-4" /> ClinicBook
        </p>
        <h1 className="font-display mt-3 text-4xl font-bold uppercase tracking-tight text-white sm:text-5xl">Welcome back</h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">Log in to manage your appointments, payments and notifications.</p>
      </div>

      <form onSubmit={onSubmit} className="animate-rise mt-8 space-y-4 rounded-2xl border border-white/12 bg-zinc-950 p-5 sm:p-6" style={{ animationDelay: '80ms' }} noValidate>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
            <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
          </p>
        ) : null}
        <div>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} />
        </div>
        <div>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className={inputCls} />
        </div>
        <Button type="submit" loading={submitting} className="w-full">
          Log in
        </Button>
        <p className="text-center text-sm text-zinc-500">
          New here?{' '}
          <Link href="/register" className="font-semibold text-cyan-200 transition hover:text-cyan-100">
            Create an account
          </Link>
        </p>
      </form>

      <div className="animate-rise mt-5 rounded-2xl border border-dashed border-white/15 p-4" style={{ animationDelay: '140ms' }}>
        <p className="mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">Demo accounts — tap to fill</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((demo) => (
            <button
              key={demo.email}
              type="button"
              onClick={() => fillDemo(demo)}
              className="rounded-full border border-white/20 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-cyan-300/60 hover:text-cyan-200"
              aria-label={`Fill demo ${demo.label} credentials`}
            >
              {demo.label} · {demo.email}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
