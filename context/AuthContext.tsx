import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { api, clearTokens, hasTokens, loadTokens, saveTokens, setAuthLostHandler } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { storage } from '../services/storage';
import type { User } from '../types';

interface SignInResult { requires2FA?: boolean }

interface AuthContextType {
  user: User | null;
  booting: boolean;
  signIn: (identifier: string, password: string, otp?: string) => Promise<SignInResult>;
  signUp: (username: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  patchUser: (patch: Partial<User>) => void;
  biometric: {
    available: boolean; enabled: boolean; locked: boolean;
    setEnabled: (on: boolean) => Promise<boolean>; unlock: () => Promise<boolean>;
  };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const BIO_KEY = 'coins_biometric_v1';
const RELOCK_AFTER_MS = 30_000;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioEnabled, setBioEnabledState] = useState(false);
  const [locked, setLocked] = useState(false);
  const bgAt = useRef<number | null>(null);
  const bioRef = useRef(false);
  bioRef.current = bioEnabled;

  const finishSignOut = useCallback(() => {
    disconnectSocket();
    setUser(null);
    setLocked(false);
  }, []);

  // ── boot ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    setAuthLostHandler(finishSignOut);
    (async () => {
      try {
        if (Platform.OS !== 'web') {
          const [hw, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
          setBioAvailable(hw && enrolled);
        }
        const bio = (await storage.get(BIO_KEY)) === '1';
        setBioEnabledState(bio);

        const t = await loadTokens();
        if (t) {
          const res = await api.get('/api/auth/me');
          setUser(res.user);
          connectSocket();
          if (bio) setLocked(true);
        }
      } catch {
        // network down or session invalid → show welcome / login
        if (!hasTokens()) setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [finishSignOut]);

  // ── re-lock when returning from background ──────────────────────────────────
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        if (bgAt.current === null) bgAt.current = Date.now();
      } else if (state === 'active') {
        if (bioRef.current && bgAt.current && Date.now() - bgAt.current > RELOCK_AFTER_MS) setLocked(true);
        bgAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const startSession = useCallback(async (res: any) => {
    await saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    setUser(res.user);
    connectSocket();
  }, []);

  const signIn: AuthContextType['signIn'] = useCallback(async (identifier, password, otp) => {
    const res = await api.post('/api/auth/login', { identifier, password, otp }, { auth: false });
    if (res.requires2FA) return { requires2FA: true };
    await startSession(res);
    return {};
  }, [startSession]);

  const signUp: AuthContextType['signUp'] = useCallback(async (username, email, password) => {
    const res = await api.post('/api/auth/register', { username, email, password }, { auth: false });
    await startSession(res);
  }, [startSession]);

  const signOut = useCallback(async () => {
    try { await api.post('/api/auth/logout'); } catch {}
    await clearTokens();
    finishSignOut();
  }, [finishSignOut]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/api/auth/me');
      setUser(res.user);
      return res.user as User;
    } catch { return null; }
  }, []);

  const patchUser = useCallback((patch: Partial<User>) => setUser((u) => (u ? { ...u, ...patch } : u)), []);

  const unlock = useCallback(async () => {
    try {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock WEVO', cancelLabel: 'Cancel', disableDeviceFallback: false });
      if (r.success) { setLocked(false); return true; }
    } catch {}
    return false;
  }, []);

  const setEnabled = useCallback(async (on: boolean) => {
    if (on) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm to enable biometric unlock' });
      if (!r.success) return false;
    }
    await storage.set(BIO_KEY, on ? '1' : '0');
    setBioEnabledState(on);
    return true;
  }, []);

  return (
    <AuthContext.Provider value={{
      user, booting, signIn, signUp, signOut, refreshUser, patchUser,
      biometric: { available: bioAvailable, enabled: bioEnabled, locked, setEnabled, unlock },
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
