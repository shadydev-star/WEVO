import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { Avatar, Coins, EmptyState, Field, IconButton, ListSkeleton, Pill, PressableScale, ScreenHeader, timeAgo } from '../components/ui';
import ChallengeSheet from '../components/ChallengeSheet';
import { statusMeta } from '../components/GameRow';
import { gameLabel } from '../constants/config';
import type { Conversation } from '../types';

type ConversationUpdate = {
  kind: 'game' | 'server';
  id: string;
  lastMessage?: string | null;
  lastAt?: string;
  status?: string;
  stakeAmount?: number;
  refetch?: boolean;
};

export default function ChatScreen() {
  const { colors } = useTheme();
  const nav = useNav();
  const { subscribe, chatUnread, setChatUnreadFromList, markConversationRead } = useRealtime();
  const [items, setItems] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const r = await api.get('/api/chat/conversations');
      setItems(r.data.conversations);
      setChatUnreadFromList(r.data.conversations);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setChatUnreadFromList]);

  useEffect(() => { load(); }, [load]);

  const scheduleReload = useCallback(() => {
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = setTimeout(() => load(true), 400);
  }, [load]);

  useEffect(() => () => { if (loadTimer.current) clearTimeout(loadTimer.current); }, []);

  useEffect(
    () => subscribe((n) => {
      if (n.type === 'MATCH_INVITE' || n.type === 'GAME_RESULT') load(true);
    }),
    [subscribe, load]
  );

  useEffect(() => {
    const s = getSocket();
    const onUpdate = (u: ConversationUpdate) => {
      if (u.refetch) { scheduleReload(); return; }

      setItems((prev) => {
        const key = `${u.kind}-${u.id}`;
        const idx = prev.findIndex((c) => `${c.kind}-${c.id}` === key);
        if (idx === -1) { scheduleReload(); return prev; }

        const current = prev[idx];
        const next: Conversation = {
          ...current,
          ...(u.lastMessage !== undefined ? { lastMessage: u.lastMessage } : {}),
          ...(u.lastAt !== undefined ? { lastAt: u.lastAt } : {}),
          ...(u.kind === 'game' && u.status !== undefined ? { status: u.status } : {}),
          ...(u.kind === 'game' && u.stakeAmount !== undefined ? { stakeAmount: u.stakeAmount } : {}),
        };

        const rest = prev.filter((_, i) => i !== idx);
        return u.lastAt !== undefined
          ? [next, ...rest].sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime())
          : [next, ...rest];
      });
    };
    s?.on('conversation:update', onUpdate);
    return () => { s?.off('conversation:update', onUpdate); };
  }, [scheduleReload]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return items;
    return items.filter(
      (c) => c.title.toLowerCase().includes(t) || (c.lastMessage?.toLowerCase().includes(t) ?? false)
    );
  }, [items, q]);

  const open = (c: Conversation) => {
    markConversationRead(c.kind, c.id);
    nav.push('ChatRoom', c.kind === 'game' ? { gameId: c.id, title: c.title } : { serverId: c.id, title: c.title });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Chat" subtitle="Negotiate stakes and settle matches" right={<IconButton icon="create-outline" onPress={() => setNewOpen(true)} />} />
      <View style={{ paddingHorizontal: 20 }}>
        <Field icon="search" placeholder="Search conversations" value={q} onChangeText={setQ} style={{ marginBottom: 6 }} />
      </View>
      <FlatList
        data={loading ? [] : shown}
        keyExtractor={(c) => `${c.kind}-${c.id}`}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
        renderItem={({ item: c }) => {
          const meta = c.kind === 'game' && c.status ? statusMeta(c.status) : null;
          const unread = chatUnread[`${c.kind}-${c.id}`] ?? (c as any).unread ?? 0;
          return (
            <PressableScale onPress={() => open(c)} haptic={false} scaleTo={0.985}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 }}>
              {c.kind === 'server' ? (
                <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="people" size={24} color={colors.gold} />
                </View>
              ) : <Avatar uri={c.avatar} name={c.title} size={52} />}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16, flex: 1 }} numberOfLines={1}>{c.title}</Text>
                    {unread > 0 && (
                      <View style={{ backgroundColor: colors.gold, borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginLeft: 8 }}>
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>{unread > 99 ? '99+' : unread}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={{ color: colors.textTertiary, fontSize: 12, marginLeft: 8 }}>{timeAgo(c.lastAt)}</Text>
                </View>
                <Text style={{ color: unread > 0 ? colors.textPrimary : colors.textSecondary, fontWeight: unread > 0 ? '700' : '400', fontSize: 14, marginTop: 2 }} numberOfLines={1}>
                  {c.lastMessage || (c.kind === 'server' ? 'Server chat' : 'No messages yet')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                  {c.kind === 'game' ? (
                    <>
                      {meta && <Pill label={meta.label} tone={meta.tone} />}
                      <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{gameLabel(c.gameType)}</Text>
                      {!!c.stakeAmount && <Coins amount={c.stakeAmount} size={11} color={colors.textTertiary} />}
                    </>
                  ) : <Pill label={`${c.memberCount} members`} tone="muted" icon="people" />}
                </View>
              </View>
            </PressableScale>
          );
        }}
        ListEmptyComponent={
          loading ? <ListSkeleton rows={6} /> :
          error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load chats" subtitle={error} action="Retry" onAction={() => load()} /> :
          <EmptyState icon="chatbubbles-outline" title={q ? 'No matches found' : 'No conversations yet'} subtitle={q ? 'Try a different name.' : 'Challenge a player to open a match chat and agree on the stake.'} action={q ? undefined : 'Start a challenge'} onAction={() => setNewOpen(true)} />
        }
      />
      <ChallengeSheet visible={newOpen} onClose={() => { setNewOpen(false); load(true); }} />
    </View>
  );
}