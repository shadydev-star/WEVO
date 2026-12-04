import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from './AuthContext';
import { useNav } from './NavContext';
import { useToast } from '../components/Toast';
import { notifyHaptic } from '../components/ui';
import type { AppNotification } from '../types';

type Listener = (n: AppNotification) => void;

interface RealtimeContextType {
  unread: number;
  setUnread: React.Dispatch<React.SetStateAction<number>>;
  refreshUnread: () => Promise<void>;
  /** Screens subscribe to get new notifications live. Returns an unsubscribe fn. */
  subscribe: (fn: Listener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextType | undefined>(undefined);

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { openNotification } = useNav();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const listeners = useRef<Set<Listener>>(new Set());
  const soundOn = user?.settings?.notifications?.sound !== false;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const openRef = useRef(openNotification);
  openRef.current = openNotification;

  const refreshUnread = useCallback(async () => {
    try {
      const res = await api.get('/api/notifications/unread-count');
      setUnread(res.data.unreadCount);
    } catch {}
  }, []);

  useEffect(() => {
    if (!user) { setUnread(0); return; }
    refreshUnread();
    // the socket is created right after sign-in; wait a tick for it to exist
    let off: (() => void) | undefined;
    const attach = () => {
      const s = getSocket();
      if (!s) return false;
      const onNotif = (n: AppNotification) => {
        setUnread((u) => u + 1);
        listeners.current.forEach((fn) => fn(n));
        if (soundOn) notifyHaptic('success');
        toastRef.current.show(`${n.title} — ${n.body}`, 'info', () => openRef.current(n));
      };
      s.on('notification', onNotif);
      off = () => s.off('notification', onNotif);
      return true;
    };
    let tries = 0;
    const iv = setInterval(() => { if (attach() || ++tries > 20) clearInterval(iv); }, 250);
    return () => { clearInterval(iv); off?.(); };
  }, [user?.id, soundOn, refreshUnread]); // eslint-disable-line react-hooks/exhaustive-deps

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  return (
    <RealtimeContext.Provider value={{ unread, setUnread, refreshUnread, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtime = () => {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used within RealtimeProvider');
  return ctx;
};
