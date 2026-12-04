import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api, resolveUrl } from '../services/api';
import { Avatar, Button, Card, Coins, EmptyState, Field, IconButton, ListSkeleton, Pill, Segmented, Sheet, notifyHaptic, timeAgo } from '../components/ui';
import { useToast } from '../components/Toast';
import { gameLabel } from '../constants/config';
import { Fonts, Type } from '../styles/tokens';
import type { Game, Report, Txn } from '../types';

type Tab = 'games' | 'reports' | 'payouts';
const FLAG_LABEL: Record<string, string> = {
  DUPLICATE_SCREENSHOT: 'Screenshot reused', REPEATED_OPPONENT: 'Repeated opponent', NEW_ACCOUNT_HIGH_STAKE: 'New account, high stake',
};

export default function ModerationScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const isAdmin = user?.role === 'ADMIN';

  const [tab, setTab] = useState<Tab>('games');
  const [games, setGames] = useState<Game[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [payouts, setPayouts] = useState<(Txn & { user: any })[]>([]);
  const [stats, setStats] = useState({ openReports: 0, pendingGames: 0, disputedGames: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decide, setDecide] = useState<{ game: Game; winnerId: string | null } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const calls: Promise<any>[] = [api.get('/api/moderation/stats'), api.get('/api/moderation/pending-games'), api.get('/api/moderation/reports', { status: 'OPEN' })];
      if (isAdmin) calls.push(api.get('/api/coins/admin/withdrawals'));
      const [s, g, r, w] = await Promise.all(calls);
      setStats(s.data); setGames(g.data.games); setReports(r.data.reports); if (w) setPayouts(w.data.withdrawals); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, [isAdmin]);
  useEffect(() => { load(); }, [load]);

  const confirmDecision = async () => {
    if (!decide) return;
    setBusy(true);
    try {
      await api.post('/api/moderation/decide', {
        gameId: decide.game.id, winnerId: decide.winnerId || undefined,
        decision: decide.winnerId ? 'WINNER_DECLARED' : 'VOID_REFUND', note: note.trim() || undefined,
      });
      notifyHaptic('success'); toast.show('Decision recorded', 'success');
      setGames((g) => g.filter((x) => x.id !== decide.game.id)); setDecide(null); setNote(''); load(true);
    } catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  const resolveReport = async (r: Report, status: 'RESOLVED' | 'DISMISSED') => {
    try { await api.patch(`/api/moderation/reports/${r.id}`, { status }); setReports((p) => p.filter((x) => x.id !== r.id)); load(true); } catch (e: any) { toast.show(e.message, 'error'); }
  };
  const suspend = (r: Report) => Alert.alert(`Suspend ${r.reported.username}?`, 'They will be signed out and unable to log in.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Suspend', style: 'destructive', onPress: async () => {
      try { await api.post('/api/moderation/ban', { userId: r.reported.id, banned: true, reason: r.reason.slice(0, 120) }); await resolveReport(r, 'RESOLVED'); toast.show('Player suspended', 'success'); } catch (e: any) { toast.show(e.message, 'error'); }
    } },
  ]);
  const payout = async (t: Txn, action: 'approve' | 'reject') => {
    try { await api.patch(`/api/coins/admin/withdrawals/${t.id}`, { action }); setPayouts((p) => p.filter((x) => x.id !== t.id)); toast.show(action === 'approve' ? 'Payout approved' : 'Payout rejected & refunded', 'success'); } catch (e: any) { toast.show(e.message, 'error'); }
  };

  const options: { id: Tab; label: string }[] = [
    { id: 'games', label: `Matches ${stats.pendingGames + stats.disputedGames || ''}`.trim() },
    { id: 'reports', label: `Reports ${stats.openReports || ''}`.trim() },
    ...(isAdmin ? [{ id: 'payouts' as Tab, label: `Payouts ${payouts.length || ''}`.trim() }] : []),
  ];
  const data: any[] = tab === 'games' ? games : tab === 'reports' ? reports : payouts;

  const renderGame = (g: Game) => (
    <Card style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{gameLabel(g.gameType)} · {timeAgo(g.updatedAt)}</Text>
        <Pill label={g.status === 'DISPUTED' ? 'DISPUTED' : 'VERIFY'} tone={g.status === 'DISPUTED' ? 'error' : 'brand'} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', marginVertical: 16 }}>
        {[g.player1, g.player2].map((p, i) => p && (
          <View key={p.id} style={{ alignItems: 'center', flex: 1 }}>
            <Avatar uri={p.photoUrl} name={p.username} size={52} ring={g.claimedWinner?.id === p.id} />
            <Text style={{ color: colors.textPrimary, fontWeight: '800', marginTop: 8 }} numberOfLines={1}>{p.username}</Text>
            {g.claimedWinner?.id === p.id && <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '800', marginTop: 2 }}>CLAIMS WIN</Text>}
          </View>
        ))}
      </View>
      <View style={{ alignItems: 'center', marginBottom: 12 }}><Coins amount={g.stakeAmount * 2} size={16} /><Text style={{ color: colors.textTertiary, fontSize: 11 }}>pot in escrow</Text></View>
      {!!g.flags?.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {g.flags.map((f) => <Pill key={f} label={FLAG_LABEL[f] || f} tone="warning" icon="warning" />)}
        </View>
      )}
      {!!g.screenshotUrl && (
        <Pressable onPress={() => setViewer(g.screenshotUrl!)}>
          <Image source={{ uri: resolveUrl(g.screenshotUrl) }} style={{ width: '100%', height: 170, borderRadius: 14, backgroundColor: colors.surfaceLight, marginBottom: 12 }} resizeMode="cover" />
        </Pressable>
      )}
      <Button title="Read match chat" icon="chatbubbles-outline" variant="outline" size="sm" onPress={() => nav.push('ChatRoom', { gameId: g.id, title: `${g.player1.username} vs ${g.player2?.username}` })} />
      <View style={{ height: 8 }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title={`${g.player1.username} wins`} size="sm" style={{ flex: 1 }} onPress={() => { setNote(''); setDecide({ game: g, winnerId: g.player1.id }); }} />
        {g.player2 && <Button title={`${g.player2.username} wins`} size="sm" style={{ flex: 1 }} onPress={() => { setNote(''); setDecide({ game: g, winnerId: g.player2!.id }); }} />}
      </View>
      <Button title="Void match & refund both" variant="ghost" size="sm" onPress={() => { setNote(''); setDecide({ game: g, winnerId: null }); }} style={{ marginTop: 4 }} />
    </Card>
  );

  const renderReport = (r: Report) => (
    <Card style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar uri={r.reported.photoUrl} name={r.reported.username} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{r.reported.username}</Text>
          <Text style={{ color: colors.textTertiary, fontSize: 12 }}>reported by {r.reporter.username} · {timeAgo(r.createdAt)}</Text>
        </View>
      </View>
      <Text style={{ color: colors.textSecondary, marginTop: 10, lineHeight: 20 }}>{r.reason}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <Button title="Resolve" size="sm" full={false} onPress={() => resolveReport(r, 'RESOLVED')} />
        <Button title="Dismiss" size="sm" full={false} variant="outline" onPress={() => resolveReport(r, 'DISMISSED')} />
        {isAdmin && <Button title="Suspend" size="sm" full={false} variant="danger" onPress={() => suspend(r)} />}
        {r.game && <Button title="View match" size="sm" full={false} variant="ghost" onPress={() => nav.push('ChatRoom', { gameId: r.game!.id, title: 'Match' })} />}
      </View>
    </Card>
  );

  const renderPayout = (t: Txn & { user: any }) => (
    <Card style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar uri={t.user?.photoUrl} name={t.user?.username} size={40} />
        <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{t.user?.username}</Text><Text style={{ color: colors.textTertiary, fontSize: 12 }}>{t.user?.email} · {timeAgo(t.createdAt)}</Text></View>
        <Coins amount={t.amount} size={16} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        <Button title="Approve" size="sm" full={false} onPress={() => payout(t, 'approve')} />
        <Button title="Reject & refund" size="sm" full={false} variant="outline" onPress={() => payout(t, 'reject')} />
      </View>
    </Card>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <View><Text style={[Type.title, { color: colors.textPrimary }]}>Moderation</Text><Text style={{ color: colors.textSecondary, fontSize: 13 }}>{isAdmin ? 'Admin' : 'Moderator'} · every decision is audit-logged</Text></View>
      </View>
      <View style={{ paddingHorizontal: 20, marginBottom: 14 }}><Segmented<Tab> value={tab} onChange={setTab} options={options} /></View>
      <FlatList
        data={loading ? [] : data} keyExtractor={(i: any) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }}
        renderItem={({ item }) => (tab === 'games' ? renderGame(item) : tab === 'reports' ? renderReport(item) : renderPayout(item))}
        ListEmptyComponent={loading ? <ListSkeleton rows={3} /> : error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load queue" subtitle={error} action="Retry" onAction={() => load()} /> : <EmptyState icon="checkmark-done-circle-outline" title="Queue is clear" subtitle="Nothing is waiting for review." />}
      />

      <Sheet visible={!!decide} onClose={() => setDecide(null)} title={decide?.winnerId ? 'Confirm winner' : 'Void match'}
        footer={<Button title={decide?.winnerId ? 'Declare winner & pay out' : 'Refund both players'} variant={decide?.winnerId ? 'primary' : 'danger'} onPress={confirmDecision} loading={busy} />}>
        {decide && (
          <>
            <Text style={{ color: colors.textSecondary, lineHeight: 21, marginBottom: 14 }}>
              {decide.winnerId
                ? `${[decide.game.player1, decide.game.player2].find((p) => p?.id === decide.winnerId)?.username} receives the ${(decide.game.stakeAmount * 2).toLocaleString()} coin pot. This cannot be undone.`
                : 'Both players get their stake back and the match ends with no winner.'}
            </Text>
            <Field label="Note for the record (optional)" value={note} onChangeText={setNote} multiline maxLength={300} placeholder="Why this decision?" />
          </>
        )}
      </Sheet>
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' }}>
          {viewer && <Image source={{ uri: resolveUrl(viewer) }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
        </Pressable>
      </Modal>
    </View>
  );
}
