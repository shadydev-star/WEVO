import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { TabName } from '../context/NavContext';
import { tap } from './ui';

const native = Platform.OS !== 'web';

const TABS: { name: TabName; label: string; icon: keyof typeof Ionicons.glyphMap; iconOn: keyof typeof Ionicons.glyphMap }[] = [
  { name: 'Profile', label: 'Profile', icon: 'person-outline', iconOn: 'person' },
  { name: 'Chat', label: 'Chat', icon: 'chatbubble-ellipses-outline', iconOn: 'chatbubble-ellipses' },
  { name: 'Servers', label: 'Servers', icon: 'server-outline', iconOn: 'server' },
  { name: 'Notifications', label: 'Alerts', icon: 'notifications-outline', iconOn: 'notifications' },
  { name: 'Settings', label: 'Settings', icon: 'settings-outline', iconOn: 'settings' },
];

export default function TabBar({ active, onChange, badges }: { active: TabName; onChange: (t: TabName) => void; badges?: Partial<Record<TabName, number>> }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const idx = TABS.findIndex((t) => t.name === active);
  const seg = w / TABS.length;

  useEffect(() => {
    Animated.spring(x, { toValue: idx * seg, useNativeDriver: native, speed: 18, bounciness: 5 }).start();
  }, [idx, seg, x]);

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', backgroundColor: colors.tabBar, borderTopWidth: 1, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 8 }}
    >
      {w > 0 && (
        <Animated.View style={{ position: 'absolute', top: -1, left: 0, width: seg, alignItems: 'center', transform: [{ translateX: x }] }}>
          <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} style={{ width: 28, height: 3, borderRadius: 2 }} />
        </Animated.View>
      )}
      {TABS.map((t) => {
        const on = t.name === active;
        const badge = badges?.[t.name] || 0;
        return (
          <Pressable key={t.name} onPress={() => { if (!on) { tap(); onChange(t.name); } }} style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }}>
            <View>
              <Ionicons name={on ? t.iconOn : t.icon} size={23} color={on ? colors.gold : colors.textTertiary} />
              {badge > 0 && (
                <View style={{ position: 'absolute', top: -4, right: -9, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
                  <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>{badge > 9 ? '9+' : badge}</Text>
                </View>
              )}
            </View>
            <Text style={{ fontSize: 10.5, marginTop: 3, fontWeight: on ? '800' : '600', color: on ? colors.gold : colors.textTertiary }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
