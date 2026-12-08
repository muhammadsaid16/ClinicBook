'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  apiGet,
  getStoredToken,
  loginRequest,
  registerRequest,
  storeToken,
  type SafeUser,
} from './api';

interface AuthContextValue {
  user: SafeUser | null;
  token: string | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<SafeUser>;
  register: (input: { email: string; fullName: string; password: string; phone?: string }) => Promise<SafeUser>;
  logout: () => void;
  setUser: (user: SafeUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Restore session once on mount: validate the stored token against /users/me.
  useEffect(() => {
    const stored = getStoredToken();
    if (!stored) {
      setReady(true);
      return;
    }
    setToken(stored);
    apiGet<SafeUser>('/users/me')
      .then((me) => setUser(me))
      .catch(() => {
        storeToken(null);
        setToken(null);
      })
      .finally(() => setReady(true));
  }, []);

  const applyAuth = useCallback((accessToken: string, nextUser: SafeUser) => {
    storeToken(accessToken);
    setToken(accessToken);
    setUser(nextUser);
    setReady(true);
    return nextUser;
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginRequest(email, password);
      return applyAuth(res.accessToken, res.user);
    },
    [applyAuth],
  );

  const register = useCallback(
    async (input: { email: string; fullName: string; password: string; phone?: string }) => {
      const res = await registerRequest(input);
      return applyAuth(res.accessToken, res.user);
    },
    [applyAuth],
  );

  const logout = useCallback(() => {
    storeToken(null);
    setToken(null);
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
