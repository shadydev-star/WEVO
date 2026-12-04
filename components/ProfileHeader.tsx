import React from 'react';
import { Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { Avatar, CountUp, Pill } from './ui';
import { Fonts, Type } from '../styles/tokens';
import Glow from './Glow';
import type { User } from '../types';

export const Stat = ({ label, value, suffix, onPress }: { label: string; value: number; suffix?: string; onPress?: () => void }) => {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color: colors.textPrimary, fontFamily: Fonts.display, fontSize: 20 }}>
        <CountUp value={value} style={{ color: colors.textPrimary, fontFamily: Fonts.display, fontSize: 20 }} />{suffix}
      </Text>
      <Text style={{ color: colors.textTertiary, fontSize: 11, fontWeight: '700', marginTop: 2, letterSpacing: 0.3 }}>{label.toUpperCase()}</Text>
    </View>
  );
};

export default function ProfileHeader({ user, children, topInset = 0 }: { user: User; children?: React.ReactNode; topInset?: number }) {
  const { colors } = useTheme();
  return (
    <View>
      <LinearGradient colors={[colors.goldDark + 'CC', colors.background]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 260 }} />
      <Glow size={300} opacity={0.35} style={{ position: 'absolute', top: -60, alignSelf: 'center' }} />
      <View style={{ alignItems: 'center', paddingTop: topInset + 20, paddingHorizontal: 20 }}>
        <Avatar uri={user.photoUrl} name={user.username} size={96} ring />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14 }}>
          <Text style={[Type.title, { color: colors.textPrimary }]}>{user.username}</Text>
          {user.isVerified && <Ionicons name="checkmark-circle" size={20} color={colors.gold} />}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
          {user.isPremium && <Pill label="PREMIUM" tone="warning" icon="star" />}
          {user.role && user.role !== 'PLAYER' && <Pill label={user.role} tone="brand" icon="shield" />}
        </View>
        {!!user.bio && <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 10, ...Type.body }}>{user.bio}</Text>}
        {children}
      </View>
    </View>
  );
}
