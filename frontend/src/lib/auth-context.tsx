'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  apiGet,
  apiPost,
  loginRequest,
  registerRequest,
  type SafeUser,
} from './api';

interface AuthContextValue {
  user: SafeUser | null;
  token: boolean;
  ready: boolean;
  login: (email: string, password: string) => Promise<SafeUser>;
  register: (input: { email: string; fullName: string; password: string; phone?: string }) => Promise<SafeUser>;
  logout: () => void;
  setUser: (user: SafeUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setToken] = useState(false);
  const [ready, setReady] = useState(false);

  // Restore the session from the HttpOnly access cookie.
  useEffect(() => {
    apiGet<SafeUser>('/users/me')
      .then((me) => {
        setUser(me);
        setToken(true);
      })
      .catch(() => {
        setUser(null);
        setToken(false);
      })
      .finally(() => setReady(true));
  }, []);

  const applyAuth = useCallback((nextUser: SafeUser) => {
    setToken(true);
    setUser(nextUser);
    setReady(true);
    return nextUser;
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginRequest(email, password);
      return applyAuth(res.user);
    },
    [applyAuth],
  );

  const register = useCallback(
    async (input: { email: string; fullName: string; password: string; phone?: string }) => {
      const res = await registerRequest(input);
      return applyAuth(res.user);
    },
    [applyAuth],
  );

  const logout = useCallback(() => {
    void apiPost('/auth/logout').catch(() => undefined);
    setToken(false);
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, token, ready, login, register, logout, setUser }),
    [user, token, ready, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
