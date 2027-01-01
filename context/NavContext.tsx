import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { AppNotification } from '../types';

export type TabName = 'Profile' | 'Chat' | 'Servers' | 'Notifications' | 'Settings';
export type RouteName =
  | 'UserProfile' | 'ChatRoom' | 'ServerDetail' | 'Wallet' | 'Security' | 'Moderation' | 'Blocked'
  | 'PostDetail' | 'Legal' | 'Followers';

export interface Route { key: number; name: RouteName; params?: any }

interface NavContextType {
  tab: TabName;
  setTab: (t: TabName) => void;
  stack: Route[];
  push: (name: RouteName, params?: any) => void;
  pop: () => boolean;
  replace: (name: RouteName, params?: any) => void;
  openNotification: (n: AppNotification) => void;
}

const NavContext = createContext<NavContextType | undefined>(undefined);
let counter = 1;

export const NavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tab, setTab] = useState<TabName>('Profile');
  const [stack, setStack] = useState<Route[]>([]);

  const push = useCallback((name: RouteName, params?: any) => setStack((s) => [...s, { key: counter++, name, params }]), []);
  const pop = useCallback(() => {
    let had = false;
    setStack((s) => { had = s.length > 0; return s.slice(0, -1); });
    return had;
  }, []);
  const replace = useCallback((name: RouteName, params?: any) => setStack((s) => [...s.slice(0, -1), { key: counter++, name, params }]), []);

  const openNotification = useCallback((n: AppNotification) => {
    const d = n.data || {};
    switch (n.type) {
      case 'MATCH_INVITE':
      case 'GAME_RESULT':
        if (d.gameId) return push('ChatRoom', { gameId: d.gameId, title: d.from || 'Match' });
        return setTab('Chat');

      case 'LIKE':
      case 'COMMENT':
        if (d.postId) return push('PostDetail', { postId: d.postId, focusComments: n.type === 'COMMENT' });
        return setTab('Profile');

      case 'COIN_RECEIVED': return push('Wallet');

      case 'FOLLOW':
        if (d.userId) return push('UserProfile', { userId: d.userId });
        return;

      case 'SERVER_EVENT':
        if (d.serverId) return push('ServerDetail', { serverId: d.serverId });
        return setTab('Servers');

      case 'MODERATION':
        if (d.gameId) return push('ChatRoom', { gameId: d.gameId, title: 'Dispute' });
        return setTab('Settings');

      case 'BADGE': return setTab('Profile');

      case 'PLAYER_READY':
        if (d.userId) return push('UserProfile', { userId: d.userId });
        return setTab('Servers');

      default:
        return setTab('Notifications');
    }
  }, [push]);

  const value = useMemo(() => ({ tab, setTab, stack, push, pop, replace, openNotification }), [tab, stack, push, pop, replace, openNotification]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
};

export const useNav = () => {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav must be used within NavProvider');
  return ctx;
};