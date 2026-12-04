import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokens } from '../api/client';
import { loadSavedBaseUrl } from '../config';
import type { User } from '../api/types';
import { unregisterPush } from '../push';
import { useTheme } from '../theme/ThemeContext';

interface Ctx {
  user: User | null; loading: boolean; isStaff: boolean; isAdmin: boolean;
  signIn: (id: string, password: string, code?: string) => Promise<void>;
  signUp: (username: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  patchUser: (p: Partial<User>) => void;
}
const AuthCtx = createContext<Ctx | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { setPref } = useTheme();

  const applyUser = useCallback((u: User | null) => {
    setUser(u);
    if (u?.settings?.theme) setPref(u.settings.theme);   // theme follows the account across devices
  }, [setPref]);

  const refreshUser = useCallback(async () => {
    try { const { user: u } = await api.get<{ user: User }>('/profile/me'); applyUser(u); return u; }
    catch { return null; }
  }, [applyUser]);

  const signOut = useCallback(async () => { await unregisterPush(); await tokens.clear(); setUser(null); }, []);

  useEffect(() => {
    tokens.onAuthLost(() => { tokens.clear(); setUser(null); });
    (async () => {
      await loadSavedBaseUrl();
      const has = await tokens.load();
      if (has) await refreshUser();
      setLoading(false);
    })();
  }, [refreshUser]);

  const finish = async (data: any) => { await tokens.set(data.accessToken, data.refreshToken); applyUser(data.user); await refreshUser(); };

  const value = useMemo<Ctx>(() => ({
    user, loading, isStaff: user?.role === 'MODERATOR' || user?.role === 'ADMIN', isAdmin: user?.role === 'ADMIN',
    signIn: async (id, password, code) => finish(await api.post('/auth/login', { email: id, password, code }, { auth: false })),
    signUp: async (username, email, password) => finish(await api.post('/auth/register', { username, email, password }, { auth: false })),
    signOut, refreshUser,
    patchUser: (p) => setUser((u) => (u ? { ...u, ...p } : u)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [user, loading, signOut, refreshUser]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
};
