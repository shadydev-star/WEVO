import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Share, Switch, Text, View } from 'react-native';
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
  const [rooms, setRooms] = useState<ServerItem[]>([]);
  const [members, setMembers] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);

  const isApp = server?.kind === 'APP';

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const s = await api.get(`/api/server/${serverId}`);
      setServer(s.data.server);
      if (s.data.server.kind === 'APP') {
        setRooms(s.data.rooms || []);
        setMembers([]);
      } else {
        setRooms([]);
        const m = await api.get(`/api/server/${serverId}/members`, { limit: 30 });
        setMembers(m.data.members);
      }
      setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, [serverId]);
  useEffect(() => { load(); }, [load]);

  const join = async () => {
    setBusy(true);
    try { await api.post('/api/server/join', { serverId }); notifyHaptic('success'); load(true); } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  const leave = () => Alert.alert('Leave room?', undefined, [
    { text: 'Stay', style: 'cancel' },
    { text: 'Leave', style: 'destructive', onPress: async () => { try { await api.del(`/api/server/${serverId}/leave`); load(true); } catch (e: any) { toast.show(e.message, 'error'); } } },
  ]);
  const remove = () => Alert.alert('Delete room?', 'All members will lose access. This cannot be undone.', [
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
            <EmptyState icon="server-outline" title="Unavailable" subtitle={error || undefined} action="Go back" onAction={() => nav.pop()} />
          ) : (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 84, height: 84, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={gameIcon(server.gameType)} size={38} color={colors.gold} />
              </View>
              <Text style={[Type.title, { color: colors.textPrimary, marginTop: 14, textAlign: 'center' }]}>{server.name}</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                <Pill label={gameLabel(server.gameType)} tone="brand" />
                {isApp ? (
                  <Pill label="GAME SERVER" tone="muted" icon="server" />
                ) : (
                  <>
                    <Pill label={`${server.memberCount} members`} tone="muted" icon="people" />
                    {!server.isPublic && <Pill label="PRIVATE" tone="warning" icon="lock-closed" />}
                  </>
                )}
              </View>
              {!!server.description && <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 12, ...Type.body }}>{server.description}</Text>}
              {!isApp && (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                  {server.isMember ? (
                    <>
                      <Button title="Room chat" icon="chatbubbles" size="sm" full={false} onPress={() => nav.push('ChatRoom', { serverId, title: server.name })} />
                      {!server.isOwner && <Button title="Leave" variant="outline" size="sm" full={false} onPress={leave} />}
                    </>
                  ) : <Button title="Join room" icon="add" size="sm" full={false} onPress={join} loading={busy} />}
                </View>
              )}
            </View>
          )}
        </LinearGradient>

        {server && isApp && (
          <View style={{ paddingHorizontal: 20 }}>
            <SectionHeader title="Rooms" action="+ Create room" onAction={() => setRoomOpen(true)} />
            {rooms.length === 0 ? (
              <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
                <Ionicons name="chatbubbles-outline" size={26} color={colors.textTertiary} />
                <Text style={{ color: colors.textSecondary, marginTop: 8, textAlign: 'center' }}>No rooms yet. Create one and invite players in.</Text>
                <Button title="Create room" size="sm" full={false} onPress={() => setRoomOpen(true)} style={{ marginTop: 12 }} />
              </Card>
            ) : (
              rooms.map((r) => (
                <PressableScale key={r.id} onPress={() => nav.push('ServerDetail', { serverId: r.id })} haptic={false} scaleTo={0.985}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border }}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={gameIcon(r.gameType)} size={20} color={colors.gold} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{r.name}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                      {r.memberCount} members{r.isMember ? ' · You’re in' : ''}
                    </Text>
                  </View>
                  {r.isMember ? <Pill label="JOINED" tone="brand" /> : null}
                </PressableScale>
              ))
            )}
          </View>
        )}

        {server && !isApp && (
          <View style={{ paddingHorizontal: 20 }}>
            {server.isOwner && !!server.joinCode && (
              <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View>
                  <Text style={{ color: colors.textTertiary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>INVITE CODE</Text>
                  <Text selectable style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: 4, marginTop: 2 }}>{server.joinCode}</Text>
                </View>
                <Button title="Share" icon="share-outline" size="sm" full={false} variant="soft" onPress={() => Share.share({ message: `Join my room “${server.name}” on WEVO with invite code ${server.joinCode}` })} />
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

            {server.isOwner && <Button title="Delete room" variant="ghost" icon="trash-outline" onPress={remove} style={{ marginTop: 24 }} />}
          </View>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', top: insets.top + 10, left: 16 }}><IconButton icon="chevron-back" onPress={() => nav.pop()} /></View>
      <EventSheet visible={eventOpen} onClose={() => setEventOpen(false)} serverId={serverId} onCreated={() => load(true)} />
      {server && isApp && <CreateRoomSheet visible={roomOpen} onClose={() => setRoomOpen(false)} appServerId={serverId} onCreated={(id) => { load(true); nav.push('ServerDetail', { serverId: id }); }} />}
    </View>
  );
}

function CreateRoomSheet({ visible, onClose, appServerId, onCreated }: { visible: boolean; onClose: () => void; appServerId: string; onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(''); const [desc, setDesc] = useState('');
  const [priv, setPriv] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setName(''); setDesc(''); setPriv(false); } }, [visible]);
  const create = async () => {
    if (name.trim().length < 3) return toast.show('Name must be at least 3 characters.', 'error');
    setBusy(true);
    try {
      const r = await api.post(`/api/server/app/${appServerId}/room`, { name: name.trim(), description: desc.trim(), isPublic: !priv });
      notifyHaptic('success'); onClose(); onCreated(r.data.room.id);
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Create a room" footer={<Button title="Create room" icon="add-circle-outline" onPress={create} loading={busy} />}>
      <Field label="Room name" value={name} onChangeText={setName} placeholder="e.g. Lagos 1v1 Stakes" maxLength={60} />
      <Field label="Description" value={desc} onChangeText={setDesc} multiline placeholder="Who is this room for?" maxLength={500} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surfaceLight, padding: 14, borderRadius: 16 }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Private room</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>Hidden from the room list. Players join with an invite code.</Text>
        </View>
        <Switch value={priv} onValueChange={setPriv} trackColor={{ true: colors.gold, false: colors.border }} thumbColor="#fff" />
      </View>
    </Sheet>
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