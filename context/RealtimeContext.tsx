import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from './AuthContext';
import { useNav } from './NavContext';
import { useToast } from '../components/Toast';
import { notifyHaptic } from '../components/ui';
import type { AppNotification } from '../types';

type Listener = (n: AppNotification) => void;

type ConversationUpdate = {
  kind: 'game' | 'server';
  id: string;
  lastMessage?: string | null;
  lastAt?: string;
  senderId?: string | null;
  status?: string;
  stakeAmount?: number;
  refetch?: boolean;
};

interface ConversationListItem { kind: 'game' | 'server'; id: string; unread?: number }

interface RealtimeContextType {
  unread: number;
  setUnread: React.Dispatch<React.SetStateAction<number>>;
  refreshUnread: () => Promise<void>;
  subscribe: (fn: Listener) => () => void;
  chatUnread: Record<string, number>;
  totalChatUnread: number;
  setChatUnreadFromList: (items: ConversationListItem[]) => void;
  markConversationRead: (kind: 'game' | 'server', id: string) => void;
  setCurrentRoom: (kind: 'game' | 'server', id: string) => void;
  clearCurrentRoom: () => void;
}

const RealtimeContext = createContext<RealtimeContextType | undefined>(undefined);

const keyOf = (kind: string, id: string) => `${kind}-${id}`;

export const RealtimeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { openNotification } = useNav();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const [chatUnread, setChatUnread] = useState<Record<string, number>>({});
  const listeners = useRef<Set<Listener>>(new Set());
  const soundOn = user?.settings?.notifications?.sound !== false;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const openRef = useRef(openNotification);
  openRef.current = openNotification;
  const currentRoomRef = useRef<string | null>(null);
  const lastChatToastRef = useRef<Record<string, number>>({});

  const refreshUnread = useCallback(async () => {
    try {
      const res = await api.get('/api/notifications/unread-count');
      setUnread(res.data.unreadCount);
    } catch {}
  }, []);

  // Notifications socket (existing behaviour)
  useEffect(() => {
    if (!user) { setUnread(0); return; }
    refreshUnread();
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

  // Chat unread + toast from conversation:update
  useEffect(() => {
    if (!user) { setChatUnread({}); return; }
    let off: (() => void) | undefined;
    const attach = () => {
      const s = getSocket();
      if (!s) return false;
      const onUpdate = (u: ConversationUpdate) => {
        if (u.refetch || !u.lastMessage) return;
        const fromOther = u.senderId && u.senderId !== user.id;
        if (!fromOther) return;

        const key = keyOf(u.kind, u.id);
        if (currentRoomRef.current === key) return; // viewing it — already read

        setChatUnread((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));

        const now = Date.now();
        if (!lastChatToastRef.current[key] || now - lastChatToastRef.current[key] > 10_000) {
          lastChatToastRef.current[key] = now;
          const label = u.kind === 'game' ? 'Match chat' : 'Server chat';
          toastRef.current.show(`New message in ${label}`, 'info');
        }
      };
      s.on('conversation:update', onUpdate);
      off = () => s.off('conversation:update', onUpdate);
      return true;
    };
    let tries = 0;
    const iv = setInterval(() => { if (attach() || ++tries > 20) clearInterval(iv); }, 250);
    return () => { clearInterval(iv); off?.(); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  const setChatUnreadFromList = useCallback((items: ConversationListItem[]) => {
    setChatUnread((prev) => {
      const next: Record<string, number> = { ...prev };
      for (const it of items) {
        const key = keyOf(it.kind, it.id);
        if (it.unread && it.unread > 0) next[key] = it.unread;
        else delete next[key];
      }
      return next;
    });
  }, []);

  const markConversationRead = useCallback((kind: 'game' | 'server', id: string) => {
    const key = keyOf(kind, id);
    setChatUnread((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    api.post('/api/chat/read', kind === 'game' ? { gameId: id } : { serverId: id }).catch(() => {});
  }, []);

  const setCurrentRoom = useCallback((kind: 'game' | 'server', id: string) => {
    currentRoomRef.current = keyOf(kind, id);
    markConversationRead(kind, id);
  }, [markConversationRead]);

  const clearCurrentRoom = useCallback(() => { currentRoomRef.current = null; }, []);

  const totalChatUnread = Object.values(chatUnread).reduce((a, b) => a + b, 0);

  return (
    <RealtimeContext.Provider
      value={{
        unread, setUnread, refreshUnread, subscribe,
        chatUnread, totalChatUnread, setChatUnreadFromList,
        markConversationRead, setCurrentRoom, clearCurrentRoom,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtime = () => {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used within RealtimeProvider');
  return ctx;
};