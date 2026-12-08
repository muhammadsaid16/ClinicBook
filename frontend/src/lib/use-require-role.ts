'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import type { Role, SafeUser } from '@/lib/api';

/**
 * Redirects to /login when signed out, or to the user's own dashboard
 * when signed in with a different role. Returns the user once allowed
 * (null while auth is resolving / redirecting).
 */
export function useRequireRole(roles: Role[]): SafeUser | null {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!roles.includes(user.role)) {
      router.replace(user.role === 'DOCTOR' ? '/doctor' : user.role === 'ADMIN' ? '/admin' : '/dashboard');
    }
    // roles is a static literal per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user, router]);

  if (!ready || !user || !roles.includes(user.role)) return null;
  return user;
}
