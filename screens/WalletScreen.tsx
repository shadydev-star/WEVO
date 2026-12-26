import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, RefreshControl, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { Paystack } from 'react-native-paystack-modal';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, Button, Chip, Coins, CountUp, EmptyState, Field, IconButton, ListSkeleton, Pill, PressableScale, Sheet, notifyHaptic, timeAgo } from '../components/ui';
import Glow from '../components/Glow';
import { useToast } from '../components/Toast';
import { Fonts, Type } from '../styles/tokens';
import type { Txn, UserLite, WalletSummary } from '../types';

const FILTERS = [{ id: '', label: 'All' }, { id: 'DEPOSIT', label: 'Deposits' }, { id: 'WITHDRAWAL', label: 'Withdrawals' }, { id: 'TRANSFER_IN', label: 'Received' }, { id: 'TRANSFER_OUT', label: 'Sent' }, { id: 'GAME_WIN', label: 'Wins' }];
const CREDIT = new Set(['DEPOSIT', 'TRANSFER_IN', 'GAME_WIN', 'REFUND']);
const META: Record<string, { icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  DEPOSIT: { icon: 'arrow-down-circle', label: 'Deposit' }, WITHDRAWAL: { icon: 'arrow-up-circle', label: 'Withdrawal' },
  TRANSFER_IN: { icon: 'download', label: 'Received' }, TRANSFER_OUT: { icon: 'paper-plane', label: 'Sent' },
  GAME_WIN: { icon: 'trophy', label: 'Match win' }, GAME_STAKE: { icon: 'lock-closed', label: 'Stake locked' },
  REFUND: { icon: 'return-up-back', label: 'Refund' }, AD_PURCHASE: { icon: 'megaphone', label: 'Advert' },
  PREMIUM: { icon: 'star', label: 'Premium' }, FEE: { icon: 'receipt', label: 'Fee' },
};

// 100 coins = ₦1,350
const COINS_PER_NAIRA = 100 / 1350;
const nairaForCoins = (coins: number) =>
  ((coins / 100) * 1350).toLocaleString(undefined, { maximumFractionDigits: 0 });

type Mode = 'deposit' | 'withdraw' | 'transfer' | 'premium' | null;

export default function WalletScreen() {
  const { colors } = useTheme();
  const { refreshUser } = useAuth();
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [sum, setSum] = useState<WalletSummary | null>(null);
  const [txns, setTxns] = useState<Txn[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const [s, h] = await Promise.all([api.get('/api/coins/summary'), api.get('/api/coins/history', { page: 1, limit: 20, type: filter || undefined })]);
      setSum(s.data); setTxns(h.data.transactions); setPage(1); setPages(h.data.pagination.pages); setError(null);
      refreshUser();
    } catch (e: any) { setError(e.message); } finally { setLoading(false); setRefreshing(false); }
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const more = async () => {
    if (moreBusy || page >= pages) return;
    setMoreBusy(true);
    try {
      const h = await api.get('/api/coins/history', { page: page + 1, limit: 20, type: filter || undefined });
      setTxns((p) => [...p, ...h.data.transactions]); setPage(page + 1);
    } catch {} finally { setMoreBusy(false); }
  };

  const action = (icon: keyof typeof Ionicons.glyphMap, label: string, m: Mode, hidden?: boolean) => hidden ? null : (
    <PressableScale onPress={() => setMode(m)} style={{ alignItems: 'center', flex: 1 }}>
      <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={24} color="#fff" />
      </View>
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 6 }}>{label}</Text>
    </PressableScale>
  );

  const header = (
    <View>
      <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ margin: 20, marginTop: 4, borderRadius: 28, padding: 22, overflow: 'hidden' }}>
        <Glow size={260} color="#fff" opacity={0.18} style={{ position: 'absolute', right: -80, top: -90 }} />
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>AVAILABLE BALANCE</Text>
        <CountUp value={sum?.coinBalance ?? 0} style={{ color: '#fff', fontFamily: Fonts.display, fontSize: 40, marginTop: 6 }} />
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 14 }}>
          <View><Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>In escrow</Text><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{(sum?.locked ?? 0).toLocaleString()}</Text></View>
          <View><Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>Pending payout</Text><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{(sum?.pendingWithdrawals ?? 0).toLocaleString()}</Text></View>
          <View><Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>Total won</Text><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{(sum?.totalWon ?? 0).toLocaleString()}</Text></View>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 22 }}>
          {action('add-circle', 'Add coins', 'deposit')}
          {action('arrow-up-circle', 'Withdraw', 'withdraw')}
          {action('paper-plane', 'Send', 'transfer')}
          {action('star', sum?.isPremium ? 'Premium ✓' : 'Premium', 'premium')}
        </View>
      </LinearGradient>
      <Text style={[Type.heading, { color: colors.textPrimary, paddingHorizontal: 20, marginBottom: 10 }]}>Activity</Text>
      <FlatList horizontal data={FILTERS} keyExtractor={(f) => f.id || 'all'} showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }} renderItem={({ item }) => <Chip label={item.label} active={filter === item.id} onPress={() => setFilter(item.id)} />} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={[Type.title, { color: colors.textPrimary }]}>Wallet</Text>
      </View>
      <FlatList
        data={loading ? [] : txns}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        onEndReached={more} onEndReachedThreshold={0.4}
        contentContainerStyle={{ paddingBottom: 40 }}
        renderItem={({ item: t }) => {
          const m = META[t.type] || { icon: 'swap-horizontal' as const, label: t.type };
          const credit = CREDIT.has(t.type);
          const locked = t.type === 'GAME_STAKE' && t.status === 'PENDING';
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: credit ? colors.successLight : colors.surfaceLight, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={m.icon} size={20} color={credit ? colors.success : colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }}>{m.label}{t.relatedUser ? ` · ${t.relatedUser.username}` : ''}</Text>
                <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>{t.description || timeAgo(t.createdAt)} · {timeAgo(t.createdAt)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Coins amount={credit ? t.amount : -t.amount} signed size={14} color={credit ? colors.success : colors.textPrimary} />
                {t.status !== 'COMPLETED' && <Pill label={locked ? 'LOCKED' : t.status} tone={t.status === 'PENDING' ? 'warning' : 'muted'} />}
              </View>
            </View>
          );
        }}
        ListFooterComponent={moreBusy ? <ListSkeleton rows={2} /> : null}
        ListEmptyComponent={loading ? <ListSkeleton rows={5} /> : error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load wallet" subtitle={error} action="Retry" onAction={() => load()} /> : <EmptyState icon="receipt-outline" title="No transactions" subtitle="Deposits, stakes, wins and transfers will show up here." />}
      />
      <MoneySheet mode={mode} onClose={() => setMode(null)} summary={sum} onDone={() => load(true)} />
    </View>
  );
}

function MoneySheet({ mode, onClose, summary, onDone }: { mode: Mode; onClose: () => void; summary: WalletSummary | null; onDone: () => void }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<UserLite | null>(null);
  const [results, setResults] = useState<UserLite[]>([]);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visible = mode !== null;
  const last = useRef<Mode>(null);
  if (mode) last.current = mode;
  const m = mode || last.current;

  useEffect(() => { if (visible) { setAmount(''); setPin(''); setNote(''); setQ(''); setTarget(null); setResults([]); } }, [visible]);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (m !== 'transfer' || q.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(() => api.get('/api/profile/search', { q: q.trim() }).then((r) => setResults(r.data.users)).catch(() => {}), 300);
  }, [q, m]);

  const n = parseInt(amount || '0', 10) || 0;
  const needPin = !!user?.hasPin && m !== 'deposit';

  const submit = async () => {
    if (m === 'deposit') {
      setBusy(true);
      try {
        // 1. Backend initializes a Paystack transaction for N coins
        const init = await api.post('/api/coins/paystack/init', { coins: n });
        const data = (init as any).data ?? init;
        const access_code = data.access_code;
        const authorization_url = data.authorization_url;
        if (!access_code && !authorization_url) throw new Error('No access code returned');

        if (Platform.OS === 'web') {
          // 2a. Web: open Paystack checkout in a new tab (WebView is not supported)
          const url = authorization_url || `https://checkout.paystack.com/${access_code}`;
          await WebBrowser.openBrowserAsync(url);
          toast.show('Complete payment in the new tab — coins will arrive shortly', 'success');
          onDone();
          onClose();
        } else {
          // 2b. Mobile: in-app Paystack modal
          await new Promise<void>((resolve, reject) => {
            Paystack.resumeTransaction(access_code, {
              onSuccess: () => { notifyHaptic('success'); resolve(); },
              onCancel: () => reject(new Error('Payment cancelled')),
              onError: (e: any) => reject(new Error(e?.message || 'Payment failed')),
            });
          });
          // 3. Do NOT credit coins here — the webhook does it.
          toast.show('Payment successful — coins will arrive shortly', 'success');
          onDone();
          onClose();
        }
      } catch (e: any) {
        notifyHaptic('error');
        toast.show(e.message, 'error');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      if (m === 'withdraw') await api.post('/api/coins/withdraw', { amount: n, pin: pin || undefined });
      else if (m === 'transfer') await api.post('/api/coins/transfer', { toUserId: target?.id, toUsername: target ? undefined : q.trim(), amount: n, note: note || undefined, pin: pin || undefined });
      else if (m === 'premium') await api.post('/api/coins/premium', { pin: pin || undefined });
      notifyHaptic('success');
      toast.show(m === 'withdraw' ? 'Withdrawal requested' : m === 'transfer' ? 'Coins sent' : 'Premium activated', 'success');
      onDone(); onClose();
    } catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const titles = { deposit: 'Add coins', withdraw: 'Withdraw', transfer: 'Send coins', premium: 'Go Premium' } as const;
  const valid = m === 'premium' ? true : m === 'transfer' ? n > 0 && (!!target || q.trim().length >= 3) : n > 0;

  const footerTitle =
    m === 'premium'
      ? `Pay ${summary?.premiumPrice?.toLocaleString()} coins`
      : m === 'deposit' && n > 0
      ? `Pay ₦${nairaForCoins(n)}`
      : titles[m || 'deposit'];

  return (
    <Sheet visible={visible} onClose={onClose} title={m ? titles[m] : ''}
      footer={<Button title={footerTitle} onPress={submit} loading={busy} disabled={!valid} />}>
      {m === 'premium' ? (
        <View>
          <Text style={{ color: colors.textSecondary, lineHeight: 21, marginBottom: 12 }}>Premium gives you a gold badge on your profile and priority in server listings for 30 days.</Text>
          {summary?.isPremium && summary.premiumUntil && <Pill label={`Active until ${new Date(summary.premiumUntil).toLocaleDateString()}`} tone="success" icon="star" />}
        </View>
      ) : (
        <>
          {m === 'transfer' && (
            target ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surfaceLight, padding: 12, borderRadius: 16, marginBottom: 14 }}>
                <Avatar uri={target.photoUrl} name={target.username} size={40} />
                <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '800' }}>{target.username}</Text>
                <PressableScale onPress={() => setTarget(null)}><Ionicons name="close-circle" size={22} color={colors.textTertiary} /></PressableScale>
              </View>
            ) : (
              <>
                <Field label="Recipient" icon="search" value={q} onChangeText={setQ} autoCapitalize="none" placeholder="Search by username" />
                {results.map((u) => (
                  <PressableScale key={u.id} onPress={() => { setTarget(u); setResults([]); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                    <Avatar uri={u.photoUrl} name={u.username} size={36} /><Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{u.username}</Text>
                  </PressableScale>
                ))}
              </>
            )
          )}
          <Field label="Amount (coins)" value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="0" />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {[100, 500, 1000, 5000].map((v) => <Chip key={v} label={v.toLocaleString()} onPress={() => setAmount(String(v))} active={n === v} />)}
          </View>
          {m === 'deposit' && n > 0 && (
            <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: -8, marginBottom: 12 }}>
              ≈ ₦{nairaForCoins(n)} · 100 coins = ₦1,350
            </Text>
          )}
          {m === 'transfer' && <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={80} />}
        </>
      )}
      {needPin && <Field label="Transaction PIN" icon="keypad-outline" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secure maxLength={6} />}
    </Sheet>
  );
}