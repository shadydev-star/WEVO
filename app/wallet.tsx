import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '../src/components/Screen';
import { Header, SectionTitle } from '../src/components/Header';
import { Card } from '../src/components/Card';
import { Press } from '../src/components/Press';
import { Button } from '../src/components/Button';
import { Chip, Pill } from '../src/components/Chip';
import { Input } from '../src/components/Input';
import { Sheet } from '../src/components/Sheet';
import { PinSheet } from '../src/components/Dialogs';
import { UserPicker } from '../src/components/UserPicker';
import { Avatar } from '../src/components/Avatar';
import { EmptyState } from '../src/components/EmptyState';
import { CountUp, Reveal, Skeleton } from '../src/components/Motion';
import { CoinText } from '../src/components/CoinText';
import { Coin } from '../src/components/Brand';
import { useToast } from '../src/components/Toast';
import { useAuth } from '../src/context/AuthContext';
import { useLiveEvent } from '../src/context/LiveContext';
import { useQuery } from '../src/hooks/useQuery';
import { useTheme } from '../src/theme/ThemeContext';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../src/api/client';
import { dateTime, money } from '../src/utils/format';
import type { MiniUser, Txn } from '../src/api/types';

interface Pkg { id: string; coins: number; price: number; label: string; bonus?: number; popular?: boolean }
const FILTERS = [['', 'All'], ['DEPOSIT', 'Deposits'], ['WITHDRAWAL', 'Withdrawals'], ['TRANSFER', 'Transfers'], ['GAME_WIN', 'Winnings'], ['GAME_STAKE', 'Stakes']] as const;
const ICON: Record<string, [keyof typeof Ionicons.glyphMap, 'in' | 'out']> = {
  DEPOSIT: ['arrow-down-circle', 'in'], WITHDRAWAL: ['arrow-up-circle', 'out'], TRANSFER_IN: ['arrow-down-circle', 'in'], TRANSFER_OUT: ['arrow-up-circle', 'out'], TRANSFER: ['swap-horizontal', 'out'],
  GAME_WIN: ['trophy', 'in'], GAME_STAKE: ['lock-closed', 'out'], GAME_REFUND: ['refresh-circle', 'in'], AD_SPEND: ['megaphone', 'out'], EVENT_ENTRY: ['ticket', 'out'], REFUND: ['refresh-circle', 'in'],
};

export default function Wallet() {
  const { colors } = useTheme(); const toast = useToast(); const { user, patchUser, refreshUser } = useAuth();
  const [filter, setFilter] = useState('');
  const [sheet, setSheet] = useState<null | 'buy' | 'withdraw' | 'transfer'>(null);
  const [pinFor, setPinFor] = useState<null | (() => (pin?: string) => Promise<void>)>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState(''); const [dest, setDest] = useState(''); const [note, setNote] = useState('');
  const [to, setTo] = useState<MiniUser | null>(null);

  const bal = useQuery(() => api.get<{ coinBalance: number; totalSpent: number; totalEarned: number; lockedInEscrow: number }>('/coins/balance'));
  const pk = useQuery(() => api.get<{ packages: Pkg[]; currency: string; testMode: boolean }>('/coins/packages'), [], { focus: false });
  const hist = useQuery(() => api.get<{ transactions: Txn[] }>(`/coins/history?limit=40${filter ? `&type=${filter}` : ''}`), [filter]);
  useLiveEvent('wallet:update', () => { bal.reload(); hist.reload(); refreshUser(); });

  const done = async (msg: string, newBalance?: number) => {
    if (typeof newBalance === 'number') patchUser({ coinBalance: newBalance });
    toast.show({ title: msg, type: 'success' }); setSheet(null); setPinFor(null); setAmount(''); setDest(''); setNote(''); setTo(null);
    bal.reload(); hist.reload();
  };
  /** Runs a money action; if a PIN is needed, prompts for it and retries */
  const withPin = (fn: (pin?: string) => Promise<any>) => async () => {
    setBusy(true);
    try { await fn(); } catch (e: any) {
      if (e.data?.requiresPin || /PIN/i.test(e.message)) { setPinFor(() => () => async (pin?: string) => { await fn(pin); }); setSheet(null); }
      else toast.show({ title: 'Failed', message: e.message, type: 'error' });
    } finally { setBusy(false); }
  };
  const submitPin = async (pin: string) => {
    if (!pinFor) return; setBusy(true); setPinErr(null);
    try { await pinFor()(pin); } catch (e: any) { setPinErr(e.message); } finally { setBusy(false); }
  };

  // ── Paystack checkout: open the hosted page, then poll until the backend confirms ──
  const [paying, setPaying] = useState<null | { reference: string; coins: number; startedAt: number }>(null);
  const checking = useRef(false);
  const check = useCallback(async (manual = false) => {
    if (!paying || checking.current) return; checking.current = true;
    try {
      const r = await api.get<{ status: string; coins: number; newBalance: number }>(`/coins/deposit/${paying.reference}`);
      if (r.status === 'COMPLETED') { setPaying(null); await done(`+${r.coins.toLocaleString()} coins added`, r.newBalance); }
      else if (r.status === 'FAILED') { setPaying(null); toast.show({ title: 'Payment failed', message: 'You were not charged. Try again or use another method.', type: 'error' }); hist.reload(); }
      else if (manual) toast.show({ title: 'Not confirmed yet', message: 'Finish the payment in the browser, then tap again.', type: 'info' });
    } catch { /* network blip — next tick retries */ } finally { checking.current = false; }
    if (paying && Date.now() - paying.startedAt > 10 * 60 * 1000) { setPaying(null); toast.show({ title: 'Still pending', message: "If you paid, your coins will arrive shortly — check History.", type: 'info' }); }
  }, [paying]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!paying) return;
    const t = setInterval(() => check(), 3000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [paying, check]);

  const buy = (p: Pkg) => withPin(async () => {
    const r: any = await api.post('/coins/deposit', { packageId: p.id });
    if (r.authorizationUrl) {
      setSheet(null); setPaying({ reference: r.reference, coins: r.coins, startedAt: Date.now() }); hist.reload();
      await WebBrowser.openBrowserAsync(r.authorizationUrl, { toolbarColor: '#03010A', controlsColor: '#B487EE' });
      return;
    }
    await done(`+${(p.coins + (p.bonus || 0)).toLocaleString()} coins added`, r.newBalance);   // test mode
  })();
  const withdraw = withPin(async (pin) => { const r: any = await api.post('/coins/withdraw', { amount: Number(amount), destination: dest || undefined, pin }); await done('Withdrawal requested', r.newBalance); });
  const transfer = withPin(async (pin) => { const r: any = await api.post('/coins/transfer', { toUserId: to!.id, amount: Number(amount), note: note || undefined, pin }); await done(`Sent to ${to!.username}`, r.newBalance); });
  const n = Number(amount);

  return (
    <Screen header={<Header title="Coin wallet" />} refreshing={hist.refreshing} onRefresh={() => { bal.refresh(); hist.refresh(); }}>
      <Reveal>
        <LinearGradient colors={colors.gradientPrimary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 22 }}>
          <Text style={{ color: 'rgba(255,255,255,.75)', fontWeight: '700', fontSize: 13 }}>Available balance</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
            <Coin size={30} /><CountUp value={bal.data?.coinBalance ?? user?.coinBalance ?? 0} style={{ color: '#fff', fontSize: 40, fontWeight: '900' }} />
          </View>
          <View style={{ flexDirection: 'row', marginTop: 18, gap: 18 }}>
            {[['Earned', bal.data?.totalEarned], ['Spent', bal.data?.totalSpent], ['In escrow', bal.data?.lockedInEscrow]].map(([l, v]) => (
              <View key={l as string}><Text style={{ color: 'rgba(255,255,255,.65)', fontSize: 11.5, fontWeight: '700' }}>{l}</Text><Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, marginTop: 2 }}>{(Number(v) || 0).toLocaleString()}</Text></View>
            ))}
          </View>
        </LinearGradient>
      </Reveal>

      {paying && (
        <Card style={{ marginTop: 14 }} glowing>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <ActivityIndicator color={colors.primaryLight} />
            <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: '800' }}>Waiting for your payment…</Text><Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>{paying.coins.toLocaleString()} coins will be added once confirmed.</Text></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <View style={{ flex: 1 }}><Button title="Cancel" size="sm" variant="secondary" onPress={() => setPaying(null)} /></View>
            <View style={{ flex: 1 }}><Button title="I've paid" size="sm" onPress={() => check(true)} /></View>
          </View>
        </Card>
      )}
      <Reveal index={1}><View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <View style={{ flex: 1 }}><Button title="Add" icon="add-circle" onPress={() => setSheet('buy')} /></View>
        <View style={{ flex: 1 }}><Button title="Send" icon="paper-plane" variant="secondary" onPress={() => setSheet('transfer')} /></View>
        <View style={{ flex: 1 }}><Button title="Payout" icon="arrow-up-circle" variant="secondary" onPress={() => setSheet('withdraw')} /></View>
      </View></Reveal>

      <SectionTitle title="History" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {FILTERS.map(([v, l]) => <Chip key={v} label={l} active={filter === v} onPress={() => setFilter(v)} />)}
      </ScrollView>
      {hist.loading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} height={64} radius={18} style={{ marginBottom: 8 }} />)
        : !hist.data?.transactions.length ? <EmptyState icon="receipt" title="No transactions yet" message="Your deposits, stakes and winnings will show up here." />
        : hist.data.transactions.map((t, i) => {
          const [icon, dir] = ICON[t.type] || ['cash', t.amount >= 0 ? 'in' : 'out'];
          const inflow = t.amount > 0 || (t.amount === 0 && dir === 'in');
          const col = inflow ? colors.success : colors.text;
          return (
            <Reveal key={t.id} index={Math.min(i, 8)}>
              <Card style={{ marginBottom: 8 }} padded={false}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13 }}>
                  <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: (inflow ? colors.success : colors.primary) + '22', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={21} color={inflow ? colors.success : colors.primaryLight} /></View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 14.5 }}>{t.description || t.type.replace(/_/g, ' ')}</Text>
                    <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 2 }}>{dateTime(t.createdAt)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={{ color: col, fontWeight: '900', fontSize: 15.5 }}>{inflow ? '+' : '−'}{Math.abs(t.amount).toLocaleString()}</Text>
                    {t.status !== 'COMPLETED' && <Pill label={t.status.toLowerCase()} tone={t.status === 'PENDING' ? 'warning' : t.status === 'REJECTED' || t.status === 'FAILED' ? 'danger' : 'muted'} />}
                  </View>
                </View>
              </Card>
            </Reveal>
          );
        })}

      <Sheet visible={sheet === 'buy'} onClose={() => setSheet(null)} title="Add coins" subtitle="Pick a package">
        {pk.data?.packages.map((p) => (
          <Press key={p.id} onPress={() => buy(p)} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: p.popular ? colors.primaryLight : colors.border, backgroundColor: colors.surface }}>
              <Coin size={30} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{p.coins.toLocaleString()}</Text>{!!p.bonus && <Pill label={`+${p.bonus} bonus`} tone="success" />}{p.popular && <Pill label="Popular" />}</View>
                <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 2 }}>{p.label} pack</Text>
              </View>
              <Text style={{ color: colors.primaryLight, fontWeight: '900', fontSize: 16, flexShrink: 0 }}>{money(p.price, pk.data?.currency)}</Text>
            </View>
          </Press>
        ))}
        <Text style={{ color: colors.textTertiary, fontSize: 12, textAlign: 'center', marginTop: 4 }}>{pk.data?.testMode ? 'Test mode — coins are added instantly and for free.' : 'Secure checkout by Paystack · card, bank transfer or USSD.'}</Text>
      </Sheet>

      <Sheet visible={sheet === 'withdraw'} onClose={() => setSheet(null)} title="Withdraw coins" subtitle="Requests are reviewed by an admin">
        <Input label="Amount" value={amount} onChangeText={(t) => setAmount(t.replace(/\D/g, ''))} keyboardType="number-pad" icon="cash" hint={`Available: ${(user?.coinBalance || 0).toLocaleString()}`} />
        <Input label="Payout details" value={dest} onChangeText={setDest} icon="card" placeholder="Bank / wallet / email" />
        <Button title="Request withdrawal" loading={busy} disabled={!n || n > (user?.coinBalance || 0)} onPress={withdraw} />
      </Sheet>

      <Sheet visible={sheet === 'transfer'} onClose={() => setSheet(null)} title="Send coins" subtitle={to ? undefined : 'Choose a player'}>
        {!to ? <UserPicker onPick={setTo} /> : <>
          <Card style={{ marginBottom: 12 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Avatar name={to.username} uri={to.photoUrl} size={42} /><Text style={{ color: colors.text, fontWeight: '800', flex: 1 }}>{to.username}</Text><Button title="Change" size="sm" variant="ghost" full={false} onPress={() => setTo(null)} /></View></Card>
          <Input label="Amount" value={amount} onChangeText={(t) => setAmount(t.replace(/\D/g, ''))} keyboardType="number-pad" icon="cash" hint={`Available: ${(user?.coinBalance || 0).toLocaleString()}`} />
          <Input label="Note (optional)" value={note} onChangeText={setNote} icon="chatbubble" />
          <Button title={`Send ${n ? n.toLocaleString() : ''} coins`} loading={busy} disabled={!n || n > (user?.coinBalance || 0)} onPress={transfer} />
        </>}
      </Sheet>

      <PinSheet visible={!!pinFor} error={pinErr} loading={busy} onSubmit={submitPin} onClose={() => { setPinFor(null); setPinErr(null); }} />
    </Screen>
  );
}
