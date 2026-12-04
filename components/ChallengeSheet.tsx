import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { GAME_TYPES } from '../constants/config';
import { Avatar, Button, Chip, Coins, Field, PressableScale, Sheet, notifyHaptic } from './ui';
import { useToast } from './Toast';
import type { UserLite } from '../types';

const QUICK = [0, 100, 500, 1000, 5000];

/**
 * Start a match: pick an opponent (or arrive with one), a game and a stake.
 * Creates the game and opens its chat so the stake can be negotiated.
 */
export default function ChallengeSheet({ visible, onClose, opponent, serverId, defaultGame, defaultStake }: {
  visible: boolean; onClose: () => void; opponent?: UserLite | null; serverId?: string | null; defaultGame?: string; defaultStake?: number;
}) {
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const [target, setTarget] = useState<UserLite | null>(opponent || null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<UserLite[]>([]);
  const [game, setGame] = useState<string>(defaultGame || 'PUBG_MOBILE');
  const [stake, setStake] = useState(String(defaultStake ?? 100));
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      setTarget(opponent || null); setQ(''); setResults([]);
      setGame(defaultGame || 'PUBG_MOBILE'); setStake(String(defaultStake ?? 100));
      refreshUser();
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(() => {
      api.get('/api/profile/search', { q: q.trim() }).then((r) => setResults(r.data.users)).catch(() => {});
    }, 300);
  }, [q]);

  const amount = Math.max(0, parseInt(stake || '0', 10) || 0);
  const balance = user?.coinBalance ?? 0;
  const tooMuch = amount > balance;

  const submit = async () => {
    if (!target && !serverId) return toast.show('Pick a player to challenge.', 'error');
    setBusy(true);
    try {
      const res = await api.post('/api/game/start', { opponentId: target?.id, serverId: serverId || undefined, gameType: game, stakeAmount: amount });
      notifyHaptic('success');
      onClose();
      nav.push('ChatRoom', { gameId: res.data.game.id, title: target?.username || 'Match' });
    } catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="New challenge"
      footer={<Button title={target ? `Challenge ${target.username}` : 'Send challenge'} icon="flash" onPress={submit} loading={busy} disabled={tooMuch || (!target && !serverId)} />}>
      {target ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surfaceLight, padding: 12, borderRadius: 16, marginBottom: 16 }}>
          <Avatar uri={target.photoUrl} name={target.username} size={42} />
          <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>{target.username}</Text>
          {!opponent && <PressableScale onPress={() => setTarget(null)}><Ionicons name="close-circle" size={22} color={colors.textTertiary} /></PressableScale>}
        </View>
      ) : (
        <>
          <Field label="Opponent" icon="search" value={q} onChangeText={setQ} placeholder="Search players by username" autoCapitalize="none" />
          {results.map((u) => (
            <PressableScale key={u.id} onPress={() => { setTarget(u); setQ(''); setResults([]); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar uri={u.photoUrl} name={u.username} size={38} />
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>{u.username}</Text>
            </PressableScale>
          ))}
          {q.trim().length >= 2 && results.length === 0 && <Text style={{ color: colors.textTertiary, marginBottom: 12 }}>No players found.</Text>}
        </>
      )}

      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 8, marginTop: 4 }}>Game</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {GAME_TYPES.map((g) => <Chip key={g.id} label={g.short} icon={g.icon as any} active={game === g.id} onPress={() => setGame(g.id)} />)}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>Stake (each player)</Text>
        <Coins amount={balance} size={12} color={colors.textTertiary} />
      </View>
      <Field value={stake} onChangeText={(t) => setStake(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="0" error={tooMuch ? 'You do not have enough coins.' : null} style={{ marginBottom: 8 }} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {QUICK.map((v) => <Chip key={v} label={v === 0 ? 'Friendly' : v.toLocaleString()} active={amount === v} onPress={() => setStake(String(v))} />)}
      </View>
      <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 14, lineHeight: 17 }}>
        You can still negotiate the stake in chat. Coins are only locked when your opponent accepts.
      </Text>
    </Sheet>
  );
}
