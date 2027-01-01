import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, EmptyState, IconButton, ListSkeleton, PressableScale, Segmented } from '../components/ui';
import { Type } from '../styles/tokens';
import type { UserLite } from '../types';

type TabId = 'followers' | 'following';

export default function FollowersScreen({ userId, initialTab = 'followers' }: { userId: string; initialTab?: TabId }) {
  const { colors } = useTheme();
  const { user: meUser } = useAuth();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabId>(initialTab);
  const [rows, setRows] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  console.log('[Followers] render | userId:', userId, '| initialTab:', initialTab, '| tab:', tab, '| rows:', rows.length);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    console.log('[Followers] loading | userId:', userId, '| tab:', tab);
    try {
      const r = await api.get(`/api/profile/${userId}/${tab}`);
      console.log('[Followers] response |', JSON.stringify(r));
      const raw = (r.data as any)?.[tab] || [];
      const key = tab === 'followers' ? 'follower' : 'following';
      const list: UserLite[] = raw
        .map((x: any) => x?.[key])
        .filter(Boolean)
        .map((u: any) => ({ ...u, id: u.id ?? u._id }));
      console.log('[Followers] mapped list |', list.length, 'items | sample:', list[0]);
      setRows(list);
      setError(null);
    } catch (e: any) {
      console.log('[Followers] load error |', e?.name, e?.status, e?.message);
      setError(e.message);
    } finally { setLoading(false); setRefreshing(false); }
  }, [userId, tab]);

  useEffect(() => { load(); }, [load]);

  const isMe = meUser?.id === userId;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={[Type.title, { color: colors.textPrimary }]}>{isMe ? 'Your network' : 'Network'}</Text>
      </View>
      <View style={{ paddingHorizontal: 20, marginBottom: 14 }}>
        <Segmented<TabId> value={tab} onChange={setTab} options={[
          { id: 'followers', label: 'Followers' },
          { id: 'following', label: 'Following' },
        ]} />
      </View>
      <FlatList
        data={loading ? [] : rows}
        keyExtractor={(u) => u.id || u.username}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }}
        renderItem={({ item }) => (
          <PressableScale onPress={() => nav.push('UserProfile', { userId: item.id })} haptic={false}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Avatar uri={item.photoUrl} name={item.username} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{item.username}</Text>
              {item.isPremium && <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '700', marginTop: 1 }}>Premium</Text>}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </PressableScale>
        )}
        ListEmptyComponent={
          loading ? <ListSkeleton rows={4} /> :
          error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load list" subtitle={error} action="Retry" onAction={() => load()} /> :
          <EmptyState
            icon="people-outline"
            title={tab === 'followers' ? 'No followers yet' : 'Not following anyone'}
            subtitle={tab === 'followers' ? 'Share your profile to get followers.' : 'Follow players you enjoy playing with.'}
          />
        }
      />
    </View>
  );
}