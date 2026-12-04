import React, { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { GAME_TYPES } from '../constants/config';
import { Button, Chip, Coins, Field, Sheet, notifyHaptic } from './ui';
import { useToast } from './Toast';

const HOURS = [1, 6, 24, 72];

/** Advertise a game using coins (optionally as a premium “sponsored” placement). */
export default function AdvertiseSheet({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated?: () => void }) {
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [game, setGame] = useState('PUBG_MOBILE');
  const [stake, setStake] = useState('0');
  const [hours, setHours] = useState(6);
  const [sponsored, setSponsored] = useState(false);
  const [pin, setPin] = useState('');
  const [price, setPrice] = useState({ pricePerHour: 50, sponsoredMultiplier: 3 });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle(''); setDesc(''); setStake('0'); setHours(6); setSponsored(false); setPin('');
    api.get('/api/ads/pricing').then((r) => setPrice(r.data)).catch(() => {});
    refreshUser();
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const cost = hours * price.pricePerHour * (sponsored ? price.sponsoredMultiplier : 1);
  const balance = user?.coinBalance ?? 0;

  const submit = async () => {
    if (!title.trim()) return toast.show('Give your ad a title.', 'error');
    setBusy(true);
    try {
      await api.post('/api/ads', { title: title.trim(), description: desc.trim(), gameType: game, stakeAmount: parseInt(stake || '0', 10) || 0, hours, sponsored, pin: pin || undefined });
      notifyHaptic('success');
      toast.show('Your ad is live.', 'success');
      refreshUser();
      onCreated?.();
      onClose();
    } catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Advertise a game"
      footer={<Button title={`Pay ${cost.toLocaleString()} coins & publish`} icon="megaphone" onPress={submit} loading={busy} disabled={cost > balance} />}>
      <Field label="Headline" value={title} onChangeText={setTitle} placeholder="e.g. 1v1 PUBG – winner takes 2,000" maxLength={80} />
      <Field label="Details (optional)" value={desc} onChangeText={setDesc} placeholder="Rules, time, platform…" multiline maxLength={300} />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Game</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {GAME_TYPES.map((g) => <Chip key={g.id} label={g.short} icon={g.icon as any} active={game === g.id} onPress={() => setGame(g.id)} />)}
      </View>
      <Field label="Stake shown on the ad" value={stake} onChangeText={(t) => setStake(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>Run for</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        {HOURS.map((h) => <Chip key={h} label={h < 24 ? `${h}h` : `${h / 24}d`} active={hours === h} onPress={() => setHours(h)} />)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surfaceLight, padding: 14, borderRadius: 16, marginBottom: 16 }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Sponsored placement</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>Shown first on the Servers tab ({price.sponsoredMultiplier}× price).</Text>
        </View>
        <Switch value={sponsored} onValueChange={setSponsored} trackColor={{ true: colors.gold, false: colors.border }} thumbColor="#fff" />
      </View>
      {user?.hasPin && <Field label="Transaction PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secure maxLength={6} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.textTertiary, fontSize: 12 }}>Your balance</Text>
        <Coins amount={balance} size={13} color={cost > balance ? colors.error : colors.textPrimary} />
      </View>
    </Sheet>
  );
}
