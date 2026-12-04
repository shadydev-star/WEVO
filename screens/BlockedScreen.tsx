import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, Button, EmptyState, IconButton, ListSkeleton } from '../components/ui';
import { useToast } from '../components/Toast';
import { Type } from '../styles/tokens';
import type { UserLite } from '../types';

export default function BlockedScreen() {
  const { colors } = useTheme();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [users, setUsers] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const r = await api.get('/api/profile/blocked'); setUsers(r.data.users); } catch (e: any) { toast.show(e.message, 'error'); } finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const unblock = async (u: UserLite) => {
    try { await api.del(`/api/profile/${u.id}/block`); setUsers((p) => p.filter((x) => x.id !== u.id)); toast.show(`${u.username} unblocked`, 'success'); } catch (e: any) { toast.show(e.message, 'error'); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={[Type.title, { color: colors.textPrimary }]}>Blocked players</Text>
      </View>
      <FlatList data={loading ? [] : users} keyExtractor={(u) => u.id} contentContainerStyle={{ flexGrow: 1 }}
        renderItem={({ item: u }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 }}>
            <Avatar uri={u.photoUrl} name={u.username} size={46} />
            <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>{u.username}</Text>
            <Button title="Unblock" size="sm" variant="outline" full={false} onPress={() => unblock(u)} />
          </View>
        )}
        ListEmptyComponent={loading ? <ListSkeleton rows={3} /> : <EmptyState icon="happy-outline" title="No blocked players" subtitle="Players you block can’t challenge, follow or send you coins." />} />
    </View>
  );
}
