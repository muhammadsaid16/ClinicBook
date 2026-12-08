'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CircleNotch, Star } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

export const btnPrimary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-cyan-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';
export const btnGhost =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/20 px-5 text-sm font-semibold text-white transition hover:border-white/50 hover:bg-white/5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';
export const btnDanger =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-red-400/40 px-5 text-sm font-semibold text-red-300 transition hover:bg-red-500/10 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'danger';
  loading?: boolean;
}

export function Button({ variant = 'primary', loading, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={cn(variant === 'primary' ? btnPrimary : variant === 'danger' ? btnDanger : btnGhost, className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <CircleNotch className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-zinc-400" role="status">
      <CircleNotch className="size-6 animate-spin text-cyan-300" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 px-6 py-12 text-center">
      <p className="font-display text-xl font-semibold uppercase tracking-wide text-white">{title}</p>
      {body ? <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-400">{body}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  CONFIRMED: 'border-emerald-400/40 text-emerald-300 bg-emerald-400/10',
  COMPLETED: 'border-cyan-300/40 text-cyan-200 bg-cyan-300/10',
  CANCELLED: 'border-red-400/40 text-red-300 bg-red-400/10',
  NO_SHOW: 'border-amber-300/40 text-amber-200 bg-amber-300/10',
  PAID: 'border-emerald-400/40 text-emerald-300 bg-emerald-400/10',
  UNPAID: 'border-white/25 text-zinc-300 bg-white/5',
  REFUNDED: 'border-amber-300/40 text-amber-200 bg-amber-300/10',
  PENDING: 'border-amber-300/40 text-amber-200 bg-amber-300/10',
  FAILED: 'border-red-400/40 text-red-300 bg-red-400/10',
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? 'border-white/25 text-zinc-300 bg-white/5';
  return (
    <span
      className={cn(
        'mono inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wider',
        style,
      )}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Rated ${value} out of 5`} role="img">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          weight={i <= Math.round(value) ? 'fill' : 'regular'}
          style={{ width: size, height: size }}
          className={i <= Math.round(value) ? 'text-cyan-300' : 'text-zinc-600'}
          aria-hidden
        />
      ))}
    </span>
  );
}

export function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mono mb-1.5 block text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-400">
      {children}
    </label>
  );
}

export const inputCls =
  'min-h-11 w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 text-sm text-white placeholder:text-zinc-500 transition focus:border-cyan-300/60 focus:outline-none';
