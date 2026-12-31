import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { setUnauthorizedHandler } from '../api/client';
import type { LoginRequest, RegisterRequest, User } from '../api/types';
import { tokenStorage } from './tokenStorage';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  user: User | null;
  status: Status;
  /** True when the last sign-out was caused by an expired / rejected token (shown on the login page). */
  sessionExpired: boolean;
  login: (body: LoginRequest) => Promise<User>;
  register: (body: RegisterRequest) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>(() => (tokenStorage.get() ? 'loading' : 'anonymous'));
  const [sessionExpired, setSessionExpired] = useState(false);

  const clearSession = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  // One global reaction to "401 on a protected call": drop the session. The request is never retried.
  useEffect(() => {
    setUnauthorizedHandler(() => { setSessionExpired(true); clearSession(); });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Restore the session after a page reload by asking the backend who the token belongs to.
  useEffect(() => {
    if (!tokenStorage.get()) return;
    let cancelled = false;
    authApi.me()
      .then((u) => { if (!cancelled) { setUser(u); setStatus('authenticated'); } })
      .catch(() => { if (!cancelled) { clearSession(); } });
    return () => { cancelled = true; };
  }, [clearSession]);

  const establish = useCallback((token: string, u: User) => {
    tokenStorage.set(token);
    setUser(u);
    setStatus('authenticated');
    setSessionExpired(false);
    return u;
  }, []);

  const login = useCallback(async (body: LoginRequest) => {
    const res = await authApi.login(body);
    return establish(res.accessToken, res.user);
  }, [establish]);

  const register = useCallback(async (body: RegisterRequest) => {
    const res = await authApi.register(body);
    return establish(res.accessToken, res.user);
  }, [establish]);

  const logout = useCallback(() => { setSessionExpired(false); clearSession(); }, [clearSession]);

  const value = useMemo(() => ({ user, status, sessionExpired, login, register, logout }), [user, status, sessionExpired, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
