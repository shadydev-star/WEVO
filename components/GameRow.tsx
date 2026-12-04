import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { Avatar, Card, Coins, Pill, timeAgo } from './ui';
import { gameLabel } from '../constants/config';
import type { Game, GameStatus } from '../types';

export const statusMeta = (s: GameStatus): { label: string; tone: 'brand' | 'success' | 'error' | 'warning' | 'muted' } => {
  switch (s) {
    case 'PENDING': return { label: 'Negotiating', tone: 'warning' };
    case 'ACCEPTED':
    case 'IN_PROGRESS': return { label: 'Live', tone: 'success' };
    case 'AWAITING_VERIFICATION': return { label: 'Verifying', tone: 'brand' };
    case 'DISPUTED': return { label: 'Disputed', tone: 'error' };
    case 'COMPLETED': return { label: 'Completed', tone: 'muted' };
    default: return { label: 'Cancelled', tone: 'muted' };
  }
};

export default function GameRow({ game, meId }: { game: Game; meId: string }) {
  const { colors } = useTheme();
  const nav = useNav();
  const other = game.player1.id === meId ? game.player2 : game.player1;
  const done = game.status === 'COMPLETED';
  const won = done && game.winner?.id === meId;
  const lost = done && !!game.winner && game.winner.id !== meId;
  const meta = statusMeta(game.status);
  return (
    <Card style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }} onPress={() => nav.push('ChatRoom', { gameId: game.id, title: other?.username || 'Open match' })}>
      <Avatar uri={other?.photoUrl} name={other?.username || '?'} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }}>{other ? `vs ${other.username}` : 'Open challenge'}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{gameLabel(game.gameType)} · {timeAgo(game.updatedAt)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        {done ? (
          <Pill label={won ? 'WON' : lost ? 'LOST' : 'DRAW'} tone={won ? 'success' : lost ? 'error' : 'muted'} />
        ) : <Pill label={meta.label} tone={meta.tone} />}
        {game.stakeAmount > 0 && <Coins amount={won ? game.stakeAmount : lost ? -game.stakeAmount : game.stakeAmount} signed={done && !!game.winner} size={12} color={won ? colors.success : lost ? colors.error : colors.textSecondary} />}
      </View>
    </Card>
  );
}
