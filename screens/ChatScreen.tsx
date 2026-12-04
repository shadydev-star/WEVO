import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../services/api';
import { Avatar, Coins, EmptyState, Field, IconButton, ListSkeleton, Pill, PressableScale, ScreenHeader, timeAgo } from '../components/ui';
import ChallengeSheet from '../components/ChallengeSheet';
import { statusMeta } from '../components/GameRow';
import { gameLabel } from '../constants/config';
import type { Conversation } from '../types';

export default function ChatScreen() {
  const { colors } = useTheme();
  const nav = useNav();
  const { subscribe } = useRealtime();
  const [items, setItems] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const r = await api.get('/api/chat/conversations');
      setItems(r.data.conversations); setError(null);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  // new invites / results change the list
  useEffect(() => subscribe((n) => { if (n.type === 'MATCH_INVITE' || n.type === 'GAME_RESULT') load(true); }), [subscribe, load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((c) => c.title.toLowerCase().includes(t)) : items;
  }, [items, q]);

  const open = (c: Conversation) =>
    nav.push('ChatRoom', c.kind === 'game' ? { gameId: c.id, title: c.title } : { serverId: c.id, title: c.title });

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
                  <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16, flex: 1 }} numberOfLines={1}>{c.title}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{timeAgo(c.lastAt)}</Text>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2 }} numberOfLines={1}>{c.lastMessage || (c.kind === 'server' ? 'Server chat' : 'No messages yet')}</Text>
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
