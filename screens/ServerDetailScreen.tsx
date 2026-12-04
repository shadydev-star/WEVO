import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, Button, Card, Chip, EmptyState, Field, IconButton, ListSkeleton, Pill, PressableScale, SectionHeader, Sheet, notifyHaptic } from '../components/ui';
import { useToast } from '../components/Toast';
import { gameIcon, gameLabel } from '../constants/config';
import { Type } from '../styles/tokens';
import type { EventItem, ServerItem, UserLite } from '../types';

const WHEN = [
  { id: '1h', label: 'In 1 hour', at: () => Date.now() + 3600e3 },
  { id: '3h', label: 'In 3 hours', at: () => Date.now() + 3 * 3600e3 },
  { id: 'tom', label: 'Tomorrow 8pm', at: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(20, 0, 0, 0); return d.getTime(); } },
  { id: '3d', label: 'In 3 days', at: () => Date.now() + 3 * 86400e3 },
  { id: '1w', label: 'Next week', at: () => Date.now() + 7 * 86400e3 },
];

export default function ServerDetailScreen({ serverId }: { serverId: string }) {
  const { colors } = useTheme();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [server, setServer] = useState<ServerItem | null>(null);
  const [members, setMembers] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const [s, m] = await Promise.all([api.get(`/api/server/${serverId}`), api.get(`/api/server/${serverId}/members`, { limit: 30 })]);
      setServer(s.data.server); setMembers(m.data.members); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, [serverId]);
  useEffect(() => { load(); }, [load]);

  const join = async () => {
    setBusy(true);
    try { await api.post('/api/server/join', { serverId }); notifyHaptic('success'); load(true); } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  const leave = () => Alert.alert('Leave server?', undefined, [
    { text: 'Stay', style: 'cancel' },
    { text: 'Leave', style: 'destructive', onPress: async () => { try { await api.del(`/api/server/${serverId}/leave`); load(true); } catch (e: any) { toast.show(e.message, 'error'); } } },
  ]);
  const remove = () => Alert.alert('Delete server?', 'All members will lose access. This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { try { await api.del(`/api/server/${serverId}`); nav.pop(); } catch (e: any) { toast.show(e.message, 'error'); } } },
  ]);
  const rsvp = async (ev: EventItem) => {
    try {
      const r = await api.post(`/api/server/${serverId}/event/${ev.id}/register`);
      setServer((s) => s && { ...s, upcomingEvents: s.upcomingEvents?.map((x) => (x.id === ev.id ? { ...x, registered: r.data.registered, attendeeCount: r.data.attendeeCount } : x)) });
    } catch (e: any) { toast.show(e.message, 'error'); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />} contentContainerStyle={{ paddingBottom: 40 }}>
        <LinearGradient colors={[colors.goldDark + 'DD', colors.background]} style={{ paddingTop: insets.top + 64, paddingHorizontal: 20, paddingBottom: 24 }}>
          {loading ? <ListSkeleton rows={2} /> : error || !server ? (
            <EmptyState icon="server-outline" title="Server unavailable" subtitle={error || undefined} action="Go back" onAction={() => nav.pop()} />
          ) : (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 84, height: 84, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={gameIcon(server.gameType)} size={38} color={colors.gold} />
              </View>
              <Text style={[Type.title, { color: colors.textPrimary, marginTop: 14, textAlign: 'center' }]}>{server.name}</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                <Pill label={gameLabel(server.gameType)} tone="brand" />
                <Pill label={`${server.memberCount} members`} tone="muted" icon="people" />
                {!server.isPublic && <Pill label="PRIVATE" tone="warning" icon="lock-closed" />}
              </View>
              {!!server.description && <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 12, ...Type.body }}>{server.description}</Text>}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                {server.isMember ? (
                  <>
                    <Button title="Server chat" icon="chatbubbles" size="sm" full={false} onPress={() => nav.push('ChatRoom', { serverId, title: server.name })} />
                    {!server.isOwner && <Button title="Leave" variant="outline" size="sm" full={false} onPress={leave} />}
                  </>
                ) : <Button title="Join server" icon="add" size="sm" full={false} onPress={join} loading={busy} />}
              </View>
            </View>
          )}
        </LinearGradient>

        {server && (
          <View style={{ paddingHorizontal: 20 }}>
            {server.isOwner && !!server.joinCode && (
              <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View>
                  <Text style={{ color: colors.textTertiary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>INVITE CODE</Text>
                  <Text selectable style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: 4, marginTop: 2 }}>{server.joinCode}</Text>
                </View>
                <Button title="Share" icon="share-outline" size="sm" full={false} variant="soft" onPress={() => Share.share({ message: `Join my server “${server.name}” on WEVO with invite code ${server.joinCode}` })} />
              </Card>
            )}

            <SectionHeader title="Events" action={server.isOwner ? '+ Schedule' : undefined} onAction={() => setEventOpen(true)} />
            {server.upcomingEvents?.length ? server.upcomingEvents.map((ev) => (
              <Card key={ev.id} style={{ marginBottom: 10 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>{ev.title}</Text>
                {!!ev.description && <Text style={{ color: colors.textSecondary, marginTop: 4 }}>{ev.description}</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
                  <View>
                    <Text style={{ color: colors.textGold, fontWeight: '700', fontSize: 13 }}>{new Date(ev.scheduledAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
                    <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 2 }}>{ev.attendeeCount} going{ev.entryFee ? ` · ${ev.entryFee} coin entry` : ''}</Text>
                  </View>
                  {server.isMember && <Button title={ev.registered ? 'Going ✓' : 'RSVP'} size="sm" full={false} variant={ev.registered ? 'soft' : 'primary'} onPress={() => rsvp(ev)} />}
                </View>
              </Card>
            )) : <Text style={{ color: colors.textTertiary, marginBottom: 8 }}>No upcoming events.</Text>}

            <SectionHeader title={`Members (${server.memberCount})`} />
            {members.map((m) => (
              <PressableScale key={m.id} onPress={() => nav.push('UserProfile', { userId: m.id })} haptic={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                <Avatar uri={m.photoUrl} name={m.username} size={40} />
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15, flex: 1 }}>{m.username}</Text>
                {m.id === server.createdBy.id && <Pill label="OWNER" tone="brand" />}
              </PressableScale>
            ))}

            {server.isOwner && <Button title="Delete server" variant="ghost" icon="trash-outline" onPress={remove} style={{ marginTop: 24 }} />}
          </View>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 10, left: 16 }}><IconButton icon="chevron-back" onPress={() => nav.pop()} /></View>
      <EventSheet visible={eventOpen} onClose={() => setEventOpen(false)} serverId={serverId} onCreated={() => load(true)} />
    </View>
  );
}

function EventSheet({ visible, onClose, serverId, onCreated }: { visible: boolean; onClose: () => void; serverId: string; onCreated: () => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [title, setTitle] = useState(''); const [desc, setDesc] = useState(''); const [fee, setFee] = useState('0'); const [when, setWhen] = useState('tom'); const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setTitle(''); setDesc(''); setFee('0'); setWhen('tom'); } }, [visible]);
  const go = async () => {
    if (!title.trim()) return toast.show('Give the event a title.', 'error');
    setBusy(true);
    try {
      await api.post(`/api/server/${serverId}/event`, { title: title.trim(), description: desc.trim(), entryFee: parseInt(fee || '0', 10) || 0, scheduledAt: new Date(WHEN.find((w) => w.id === when)!.at()).toISOString() });
      notifyHaptic('success'); onCreated(); onClose();
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Schedule an event" footer={<Button title="Create event" onPress={go} loading={busy} />}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Weekend Tournament" />
      <Field label="Description" value={desc} onChangeText={setDesc} multiline />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>When</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {WHEN.map((w) => <Chip key={w.id} label={w.label} active={when === w.id} onPress={() => setWhen(w.id)} />)}
      </View>
      <Field label="Entry fee (coins)" value={fee} onChangeText={(t) => setFee(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
    </Sheet>
  );
}
