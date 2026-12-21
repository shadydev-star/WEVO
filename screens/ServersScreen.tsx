import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { Avatar, Button, Card, Chip, Coins, EmptyState, Field, FadeIn, IconButton, ListSkeleton, Pill, PressableScale, ScreenHeader, SectionHeader, Sheet, notifyHaptic } from '../components/ui';
import ServerRow from '../components/ServerRow';
import ChallengeSheet from '../components/ChallengeSheet';
import { useToast } from '../components/Toast';
import { GAME_TYPES, gameIcon, gameLabel } from '../constants/config';
import type { Ad, EventItem, ReadyEntry, ServerItem, UserLite } from '../types';

export default function ServersScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const { chatUnread } = useRealtime();

  const [mine, setMine] = useState<ServerItem[]>([]);
  const [discover, setDiscover] = useState<ServerItem[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [ready, setReady] = useState<ReadyEntry[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [readyOpen, setReadyOpen] = useState(false);
  const [challenge, setChallenge] = useState<{ opp: UserLite; game: string; stake: number } | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const amReady = ready.some((r) => r.user.id === user?.id);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const [m, d, a, r, e] = await Promise.all([
        api.get('/api/server/my'),
        api.get('/api/server', { gameType: filter, search: search.trim() || undefined }),
        api.get('/api/ads'),
        api.get('/api/server/ready'),
        api.get('/api/server/events/upcoming'),
      ]);
      setMine(m.data.servers); setDiscover(d.data.servers); setAds(a.data.ads); setReady(r.data.ready); setEvents(e.data.events); setError(null);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, [filter, search]);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => load(), search ? 350 : 0);
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  // live "ready to contest" feed
  useEffect(() => {
    const s = getSocket();
    const onReady = (entry: ReadyEntry) => setReady((prev) => [entry, ...prev.filter((x) => x.user.id !== entry.user.id)]);
    const onUnready = ({ userId }: { userId: string }) => setReady((prev) => prev.filter((x) => x.user.id !== userId));
    s?.on('player:ready', onReady);
    s?.on('player:unready', onUnready);
    return () => { s?.off('player:ready', onReady); s?.off('player:unready', onUnready); };
  }, []);

  const join = async (s: ServerItem) => {
    setJoiningId(s.id);
    try { await api.post('/api/server/join', { serverId: s.id }); notifyHaptic('success'); toast.show(`Joined ${s.name}`, 'success'); load(true); }
    catch (e: any) { toast.show(e.message, 'error'); } finally { setJoiningId(null); }
  };

  const toggleEvent = async (ev: EventItem) => {
    try {
      const r = await api.post(`/api/server/${ev.serverId}/event/${ev.id}/register`);
      setEvents((prev) => prev.map((x) => (x.id === ev.id ? { ...x, registered: r.data.registered, attendeeCount: r.data.attendeeCount } : x)));
      toast.show(r.data.registered ? 'You’re registered' : 'Registration removed', 'success');
    } catch (e: any) { toast.show(e.message, 'error'); }
  };

  const stopReady = async () => { try { await api.del('/api/server/ready'); setReady((p) => p.filter((r) => r.user.id !== user?.id)); } catch (e: any) { toast.show(e.message, 'error'); } };

  const openAd = (ad: Ad) => {
    api.post(`/api/ads/${ad.id}/click`).catch(() => {});
    if (ad.user && ad.user.id !== user?.id) setChallenge({ opp: ad.user, game: ad.gameType, stake: ad.stakeAmount });
    else if (ad.server) nav.push('ServerDetail', { serverId: ad.server.id });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Servers" subtitle="Find players and get matched"
        right={<View style={{ flexDirection: 'row', gap: 8 }}><IconButton icon="key-outline" onPress={() => setJoinOpen(true)} /><IconButton icon="add" onPress={() => setCreateOpen(true)} /></View>} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">

        {loading ? <ListSkeleton rows={5} /> : error ? (
          <EmptyState icon="cloud-offline-outline" title="Couldn’t load servers" subtitle={error} action="Retry" onAction={() => load()} />
        ) : (
          <FadeIn>
            {/* sponsored */}
            {ads.length > 0 && (
              <View style={{ marginBottom: 8 }}>
                <SectionHeader title="Featured games" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
                  {ads.map((ad) => (
                    <PressableScale key={ad.id} onPress={() => openAd(ad)} style={{ width: 250 }}>
                      <LinearGradient colors={ad.sponsored ? [colors.gradientStart, colors.gradientEnd] : [colors.surfaceLight, colors.surface]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                        style={{ borderRadius: 20, padding: 16, minHeight: 130, borderWidth: ad.sponsored ? 0 : 1, borderColor: colors.border }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Ionicons name={gameIcon(ad.gameType)} size={22} color={ad.sponsored ? '#fff' : colors.gold} />
                          {ad.sponsored && <View style={{ backgroundColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>SPONSORED</Text></View>}
                        </View>
                        <Text numberOfLines={2} style={{ color: ad.sponsored ? '#fff' : colors.textPrimary, fontWeight: '800', fontSize: 16, marginTop: 10 }}>{ad.title}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 12 }}>
                          <Text style={{ color: ad.sponsored ? 'rgba(255,255,255,0.8)' : colors.textSecondary, fontSize: 12 }}>@{ad.user?.username}</Text>
                          {ad.stakeAmount > 0 && <Coins amount={ad.stakeAmount} size={12} color={ad.sponsored ? '#fff' : colors.textPrimary} />}
                        </View>
                      </LinearGradient>
                    </PressableScale>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* ready to contest */}
            <SectionHeader title="Ready to contest" action={amReady ? 'Stop' : 'I’m ready'} onAction={amReady ? stopReady : () => setReadyOpen(true)} />
            {ready.length === 0 ? (
              <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
                <Ionicons name="flash-outline" size={26} color={colors.textTertiary} />
                <Text style={{ color: colors.textSecondary, marginTop: 8, textAlign: 'center' }}>Nobody is looking for a match right now. Be the first — tap “I’m ready”.</Text>
              </Card>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
                {ready.map((r) => (
                  <Card key={r.id} style={{ width: 168, alignItems: 'center', paddingVertical: 16 }}>
                    <PressableScale onPress={() => nav.push('UserProfile', { userId: r.user.id })} haptic={false}><Avatar uri={r.user.photoUrl} name={r.user.username} size={52} ring /></PressableScale>
                    <Text style={{ color: colors.textPrimary, fontWeight: '800', marginTop: 10 }} numberOfLines={1}>{r.user.username}</Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{gameLabel(r.gameType)}</Text>
                    <View style={{ marginVertical: 8 }}><Coins amount={r.stakeAmount} size={13} /></View>
                    {r.user.id === user?.id ? <Pill label="YOU" tone="brand" /> : <Button title="Challenge" size="sm" onPress={() => setChallenge({ opp: r.user, game: r.gameType, stake: r.stakeAmount })} />}
                  </Card>
                ))}
              </ScrollView>
            )}

            {/* events */}
            {events.length > 0 && (
              <>
                <SectionHeader title="Upcoming events" />
                {events.slice(0, 4).map((ev) => (
                  <Card key={ev.id} style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <View style={{ width: 52, alignItems: 'center', backgroundColor: colors.goldLight, borderRadius: 14, paddingVertical: 8 }}>
                      <Text style={{ color: colors.textGold, fontSize: 11, fontWeight: '800' }}>{new Date(ev.scheduledAt).toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</Text>
                      <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '800' }}>{new Date(ev.scheduledAt).getDate()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{ev.title}</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>{ev.serverName} · {new Date(ev.scheduledAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {ev.attendeeCount} going</Text>
                    </View>
                    <Button title={ev.registered ? 'Going' : 'RSVP'} size="sm" full={false} variant={ev.registered ? 'soft' : 'primary'} onPress={() => toggleEvent(ev)} />
                  </Card>
                ))}
              </>
            )}

            {/* my servers */}
            {mine.length > 0 && (
              <>
                <SectionHeader title="Your servers" />
                {mine.map((s) => (
                  <ServerRow
                    key={s.id}
                    server={s}
                    unread={chatUnread[`server-${s.id}`] || 0}
                    onOpen={() => nav.push('ServerDetail', { serverId: s.id })}
                  />
                ))}
              </>
            )}

            {/* discover */}
            <SectionHeader title="Discover" />
            <Field icon="search" placeholder="Search public servers" value={search} onChangeText={setSearch} style={{ marginBottom: 10 }} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, marginBottom: 14 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
              <Chip label="All" active={!filter} onPress={() => setFilter(null)} />
              {GAME_TYPES.map((g) => <Chip key={g.id} label={g.short} icon={g.icon as any} active={filter === g.id} onPress={() => setFilter(filter === g.id ? null : g.id)} />)}
            </ScrollView>
            {discover.length === 0 ? <EmptyState icon="server-outline" title="No servers found" subtitle="Create one and invite your friends." action="Create server" onAction={() => setCreateOpen(true)} />
              : discover.map((s) => <ServerRow key={s.id} server={s} onOpen={() => nav.push('ServerDetail', { serverId: s.id })} onJoin={() => join(s)} joining={joiningId === s.id} />)}
          </FadeIn>
        )}
      </ScrollView>

      <CreateServerSheet visible={createOpen} onClose={() => setCreateOpen(false)} onCreated={(id) => { load(true); nav.push('ServerDetail', { serverId: id }); }} />
      <JoinCodeSheet visible={joinOpen} onClose={() => setJoinOpen(false)} onJoined={(id) => { load(true); nav.push('ServerDetail', { serverId: id }); }} />
      <ReadySheet visible={readyOpen} onClose={() => setReadyOpen(false)} onDone={() => load(true)} />
      {challenge && <ChallengeSheet visible onClose={() => setChallenge(null)} opponent={challenge.opp} defaultGame={challenge.game} defaultStake={challenge.stake} />}
    </View>
  );
}

function CreateServerSheet({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(''); const [desc, setDesc] = useState('');
  const [game, setGame] = useState('PUBG_MOBILE'); const [priv, setPriv] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setName(''); setDesc(''); setPriv(false); } }, [visible]);
  const create = async () => {
    if (name.trim().length < 3) return toast.show('Name must be at least 3 characters.', 'error');
    setBusy(true);
    try {
      const r = await api.post('/api/server/create', { name: name.trim(), description: desc.trim(), gameType: game, isPublic: !priv });
      notifyHaptic('success'); onClose(); onCreated(r.data.server.id);
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Create a server" footer={<Button title="Create server" icon="add-circle-outline" onPress={create} loading={busy} />}>
      <Field label="Server name" value={name} onChangeText={setName} placeholder="e.g. Lagos PUBG Arena" maxLength={60} />
      <Field label="Description" value={desc} onChangeText={setDesc} multiline placeholder="What is this server about?" maxLength={500} />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Main game</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {GAME_TYPES.map((g) => <Chip key={g.id} label={g.short} icon={g.icon as any} active={game === g.id} onPress={() => setGame(g.id)} />)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surfaceLight, padding: 14, borderRadius: 16 }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Private server</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>Hidden from Discover. Players join with an invite code.</Text>
        </View>
        <Switch value={priv} onValueChange={setPriv} trackColor={{ true: colors.gold, false: colors.border }} thumbColor="#fff" />
      </View>
    </Sheet>
  );
}

function JoinCodeSheet({ visible, onClose, onJoined }: { visible: boolean; onClose: () => void; onJoined: (id: string) => void }) {
  const toast = useToast();
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setCode(''); }, [visible]);
  const join = async () => {
    setBusy(true);
    try { const r = await api.post('/api/server/join', { code: code.trim() }); notifyHaptic('success'); onClose(); onJoined(r.data.serverId); }
    catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Join with invite code" footer={<Button title="Join server" onPress={join} loading={busy} disabled={code.trim().length < 4} />}>
      <Field label="Invite code" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="A1B2C3" maxLength={10} icon="key-outline" />
    </Sheet>
  );
}

function ReadySheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [game, setGame] = useState('PUBG_MOBILE'); const [stake, setStake] = useState('500'); const [minutes, setMinutes] = useState(30); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await api.post('/api/server/ready', { gameType: game, stakeAmount: parseInt(stake || '0', 10) || 0, minutes }); notifyHaptic('success'); onDone(); onClose(); }
    catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Ready to contest" footer={<Button title="Go live" icon="flash" onPress={go} loading={busy} />}>
      <Text style={{ color: colors.textSecondary, marginBottom: 14, lineHeight: 20 }}>Let other players know you’re up for a match. Your card disappears automatically.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {GAME_TYPES.map((g) => <Chip key={g.id} label={g.short} icon={g.icon as any} active={game === g.id} onPress={() => setGame(g.id)} />)}
      </View>
      <Field label="Stake you’ll play for" value={stake} onChangeText={(t) => setStake(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Stay ready for</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[15, 30, 60, 120].map((m) => <Chip key={m} label={m < 60 ? `${m} min` : `${m / 60} hr`} active={minutes === m} onPress={() => setMinutes(m)} />)}
      </View>
    </Sheet>
  );
}