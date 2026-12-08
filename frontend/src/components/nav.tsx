'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { List, SignOut, X } from '@phosphor-icons/react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';

function dashboardPath(role: string): string {
  if (role === 'DOCTOR') return '/doctor';
  if (role === 'ADMIN') return '/admin';
  return '/dashboard';
}

export function Nav() {
  const { user, ready, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const links = [
    { href: '/doctors', label: 'Doctors' },
    { href: '/#how', label: 'How it works' },
  ];
  if (user) links.push({ href: dashboardPath(user.role), label: 'Dashboard' });

  const handleLogout = () => {
    logout();
    setOpen(false);
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-black/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="ClinicBook home">
          <span className="flex size-9 items-center justify-center rounded-[10px] bg-white">
            <svg viewBox="0 0 40 40" className="size-9" aria-hidden>
              <path d="M7 20h8l3.2-7.5 5 15L26.4 20H33" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="26.4" cy="20" r="2.4" fill="#22d3ee" />
            </svg>
          </span>
          <span className="font-display text-lg font-bold uppercase tracking-wide text-white">
            Clinic<span className="text-cyan-300">Book</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'text-sm font-medium transition hover:text-white',
                pathname === link.href ? 'text-white' : 'text-zinc-400',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {!ready ? (
            <span className="text-sm text-zinc-500">…</span>
          ) : user ? (
            <>
              <span className="max-w-44 truncate text-sm text-zinc-300" title={user.email}>
                {user.fullName}
              </span>
              <span className="mono rounded-full border border-white/20 px-2 py-0.5 text-[10px] tracking-widest text-zinc-300">
                {user.role}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-4 text-sm font-medium text-white transition hover:border-white/50 hover:bg-white/5"
              >
                <SignOut className="size-4" aria-hidden /> Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-sm font-medium text-zinc-300 transition hover:text-white">
                Log in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-cyan-300"
              >
                Book a visit
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="flex size-11 items-center justify-center rounded-lg border border-white/15 text-white md:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" aria-hidden /> : <List className="size-5" aria-hidden />}
        </button>
      </div>

      {open ? (
        <nav className="border-t border-white/10 px-4 py-4 md:hidden" aria-label="Mobile">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-200 transition hover:bg-white/5"
              >
                {link.label}
              </Link>
            ))}
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-red-300 transition hover:bg-white/5"
              >
                <SignOut className="size-4" aria-hidden /> Log out ({user.email})
              </button>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-3 text-sm font-medium text-zinc-200 transition hover:bg-white/5"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-black"
                >
                  Book a visit
                </Link>
              </>
            )}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
