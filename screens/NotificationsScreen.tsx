import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../services/api';
import { Button, Chip, EmptyState, IconButton, ListSkeleton, PressableScale, ScreenHeader, timeAgo, notifyHaptic } from '../components/ui';
import { useToast } from '../components/Toast';
import type { AppNotification, NotificationType } from '../types';

const GROUPS = [
  { id: '', label: 'All' }, { id: 'match', label: 'Matches' }, { id: 'coin', label: 'Coins' },
  { id: 'social', label: 'Social' }, { id: 'event', label: 'Events' }, { id: 'result', label: 'Results' },
];

const ICON: Record<NotificationType, { icon: keyof typeof Ionicons.glyphMap; tone: 'brand' | 'success' | 'error' | 'warning' }> = {
  MATCH_INVITE: { icon: 'flash', tone: 'brand' }, PLAYER_READY: { icon: 'radio-button-on', tone: 'success' },
  COIN_RECEIVED: { icon: 'wallet', tone: 'success' }, COMMENT: { icon: 'chatbubble', tone: 'brand' },
  LIKE: { icon: 'heart', tone: 'error' }, FOLLOW: { icon: 'person-add', tone: 'brand' },
  SERVER_EVENT: { icon: 'calendar', tone: 'warning' }, GAME_RESULT: { icon: 'trophy', tone: 'warning' },
  MODERATION: { icon: 'shield-checkmark', tone: 'brand' }, BADGE: { icon: 'ribbon', tone: 'warning' },
};

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const nav = useNav();
  const toast = useToast();
  const { unread, setUnread, subscribe, refreshUnread } = useRealtime();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [group, setGroup] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const r = await api.get('/api/notifications/fetch', { group: group || undefined, limit: 50 });
      setItems(r.data.notifications); setUnread(r.data.unreadCount); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, [group, setUnread]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe(() => load(true)), [subscribe, load]);

  const markRead = async (n: AppNotification) => {
    if (n.isRead) return;
    setItems((p) => p.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    setUnread((u) => Math.max(0, u - 1));
    api.patch(`/api/notifications/${n.id}/read`).catch(() => refreshUnread());
  };

  const open = (n: AppNotification) => { markRead(n); nav.openNotification(n); };

  const markAll = async () => {
    try { await api.patch('/api/notifications/read-all'); setItems((p) => p.map((x) => ({ ...x, isRead: true }))); setUnread(0); } catch (e: any) { toast.show(e.message, 'error'); }
  };

  const remove = (n: AppNotification) => Alert.alert('Delete notification?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await api.del(`/api/notifications/${n.id}`); setItems((p) => p.filter((x) => x.id !== n.id)); if (!n.isRead) setUnread((u) => Math.max(0, u - 1)); } catch {}
    } },
  ]);

  const respondInvite = async (n: AppNotification, accept: boolean) => {
    setActing(n.id + (accept ? 'a' : 'd'));
    try {
      await api.post(`/api/game/${n.data.gameId}/${accept ? 'accept' : 'decline'}`);
      markRead(n); notifyHaptic('success');
      if (accept) nav.push('ChatRoom', { gameId: n.data.gameId, title: n.data.from || 'Match' });
      else { toast.show('Challenge declined', 'info'); load(true); }
    } catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); } finally { setActing(null); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Alerts" subtitle={unread ? `${unread} unread` : 'You’re all caught up'}
        right={<View style={{ flexDirection: 'row', gap: 8 }}>
          {unread > 0 && <IconButton icon="checkmark-done" onPress={markAll} />}
          <IconButton icon="options-outline" onPress={() => nav.setTab('Settings')} />
        </View>} />
      <View style={{ height: 52 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
          {GROUPS.map((g) => <Chip key={g.id} label={g.label} active={group === g.id} onPress={() => setGroup(g.id)} />)}
        </ScrollView>
      </View>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(n) => n.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
        renderItem={({ item: n }) => {
          const meta = ICON[n.type] || ICON.MODERATION;
          const tone = meta.tone === 'success' ? colors.success : meta.tone === 'error' ? colors.error : meta.tone === 'warning' ? colors.warning : colors.gold;
          const canRespond = n.type === 'MATCH_INVITE' && n.data?.gameId && /challenged/i.test(n.title) && !n.isRead;
          return (
            <PressableScale onPress={() => open(n)} onLongPress={() => remove(n)} haptic={false} scaleTo={0.985}
              style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 20, paddingVertical: 14, backgroundColor: n.isRead ? 'transparent' : colors.goldLight }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tone + '26', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={meta.icon} size={20} color={tone} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: n.isRead ? '700' : '800', fontSize: 15, flex: 1 }}>{n.title}</Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{timeAgo(n.createdAt)}</Text>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 3, lineHeight: 20 }}>{n.body}</Text>
                {canRespond && (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <Button title="Accept" size="sm" full={false} icon="checkmark" loading={acting === n.id + 'a'} onPress={() => respondInvite(n, true)} />
                    <Button title="Decline" size="sm" full={false} variant="outline" loading={acting === n.id + 'd'} onPress={() => respondInvite(n, false)} />
                  </View>
                )}
              </View>
              {!n.isRead && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.gold, marginTop: 6 }} />}
            </PressableScale>
          );
        }}
        ListEmptyComponent={
          loading ? <ListSkeleton rows={6} /> :
          error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load alerts" subtitle={error} action="Retry" onAction={() => load()} /> :
          <EmptyState icon="notifications-off-outline" title="Nothing here yet" subtitle="Match invites, coin activity and results will appear here." />
        }
      />
    </View>
  );
}
