import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { Button, Card, Pill } from './ui';
import { gameIcon, gameLabel } from '../constants/config';
import type { ServerItem } from '../types';

export default function ServerRow({
  server, onOpen, onJoin, joining, unread = 0,
}: {
  server: ServerItem;
  onOpen: () => void;
  onJoin?: () => void;
  joining?: boolean;
  unread?: number;
}) {
  const { colors } = useTheme();
  return (
    <Card onPress={onOpen} style={{ marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={gameIcon(server.gameType)} size={24} color={colors.gold} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{server.name}</Text>
          {!server.isPublic && <Ionicons name="lock-closed" size={13} color={colors.textTertiary} />}
          {unread > 0 && (
            <View style={{ backgroundColor: colors.gold, borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 11 }}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          )}
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{gameLabel(server.gameType)} · {server.memberCount} members</Text>
        {!!server.description && <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 4 }} numberOfLines={1}>{server.description}</Text>}
      </View>
      {server.isMember ? <Pill label="JOINED" tone="success" /> : onJoin ? <Button title="Join" size="sm" full={false} onPress={onJoin} loading={joining} /> : null}
    </Card>
  );
}