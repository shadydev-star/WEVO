import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TouchableWithoutFeedback, View, ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { Fonts, Radius, Type } from '../styles/tokens';
import { resolveUrl } from '../services/api';

const native = Platform.OS !== 'web';
export const tap = () => { if (native) Haptics.selectionAsync().catch(() => {}); };
export const thud = () => { if (native) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };
export const notifyHaptic = (t: 'success' | 'error' = 'success') => {
  if (native) Haptics.notificationAsync(t === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
};

/* ───────────────────────── PressableScale ───────────────────────── */
export function PressableScale({
  children, onPress, onLongPress, style, disabled, haptic = true, scaleTo = 0.97,
}: {
  children: React.ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>;
  disabled?: boolean; haptic?: boolean; scaleTo?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: native, speed: 40, bounciness: 0 }).start();
  return (
    <Pressable
      disabled={disabled}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      onPress={() => { if (haptic) tap(); onPress?.(); }}
      onLongPress={onLongPress}
    >
      <Animated.View style={[style, { transform: [{ scale }] }, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ───────────────────────── Buttons ───────────────────────── */
type Variant = 'primary' | 'outline' | 'ghost' | 'danger' | 'soft';

export function Button({
  title, onPress, loading, disabled, variant = 'primary', icon, size = 'md', style, full = true,
}: {
  title: string; onPress?: () => void; loading?: boolean; disabled?: boolean; variant?: Variant;
  icon?: keyof typeof Ionicons.glyphMap; size?: 'sm' | 'md'; style?: StyleProp<ViewStyle>; full?: boolean;
}) {
  const { colors } = useTheme();
  const h = size === 'sm' ? 38 : 52;
  const fg = variant === 'primary' ? colors.onPrimary
    : variant === 'danger' ? '#fff'
    : variant === 'ghost' ? colors.textSecondary : colors.gold;

  const content = loading ? (
    <ActivityIndicator color={fg} />
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={fg} />}
      <Text style={{ color: fg, fontFamily: Fonts.displaySemi, fontSize: size === 'sm' ? 13 : 15, letterSpacing: 0.1 }}>{title}</Text>
    </View>
  );

  const base: ViewStyle = {
    height: h, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: size === 'sm' ? 16 : 24, alignSelf: full ? 'stretch' : 'flex-start', overflow: 'hidden',
  };

  return (
    <PressableScale onPress={loading ? undefined : onPress} disabled={disabled || loading} style={[{ alignSelf: full ? 'stretch' : 'flex-start' }, style]}>
      {variant === 'primary' || variant === 'danger' ? (
        <LinearGradient
          colors={variant === 'danger' ? ['#FF6B7A', '#E5484D'] : [colors.gradientStart, colors.gradientEnd]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={[base, variant === 'primary' && { shadowColor: colors.gold, shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 }]}
        >
          {content}
        </LinearGradient>
      ) : (
        <View style={[base, variant === 'outline' && { borderWidth: 1.5, borderColor: colors.gold }, variant === 'soft' && { backgroundColor: colors.goldLight }]}>
          {content}
        </View>
      )}
    </PressableScale>
  );
}

export function IconButton({ icon, onPress, size = 40, color, badge, style }: {
  icon: keyof typeof Ionicons.glyphMap; onPress?: () => void; size?: number; color?: string; badge?: number; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceLight, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Ionicons name={icon} size={size * 0.5} color={color || colors.textPrimary} />
      {!!badge && (
        <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </PressableScale>
  );
}

/* ───────────────────────── Avatar ───────────────────────── */
export function Avatar({ uri, name, size = 44, ring }: { uri?: string | null; name?: string; size?: number; ring?: boolean }) {
  const { colors } = useTheme();
  const src = resolveUrl(uri);
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  const inner = src ? (
    <Image source={{ uri: src }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceLight }} />
  ) : (
    <LinearGradient colors={[colors.gradientStart, colors.goldDark]} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.onPrimary, fontFamily: Fonts.display, fontSize: size * 0.42 }}>{initial}</Text>
    </LinearGradient>
  );
  if (!ring) return inner;
  return (
    <View style={{ padding: 3, borderRadius: (size + 6) / 2, borderWidth: 2, borderColor: colors.gold, shadowColor: colors.gold, shadowOpacity: 0.6, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } }}>
      {inner}
    </View>
  );
}

/* ───────────────────────── Coin ───────────────────────── */
export function CoinIcon({ size = 18 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <LinearGradient colors={[colors.gradientStart, colors.goldDark]} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.66, height: size * 0.66, borderRadius: size, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontFamily: Fonts.display, fontSize: size * 0.36, marginTop: -1 }}>C</Text>
      </View>
    </LinearGradient>
  );
}

export function Coins({ amount, size = 15, color, signed, style }: { amount: number; size?: number; color?: string; signed?: boolean; style?: any }) {
  const { colors } = useTheme();
  const sign = signed ? (amount > 0 ? '+' : amount < 0 ? '−' : '') : '';
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 5 }, style]}>
      <CoinIcon size={size + 3} />
      <Text style={{ color: color || colors.textPrimary, fontFamily: Fonts.displaySemi, fontSize: size }}>
        {sign}{Math.abs(amount).toLocaleString()}
      </Text>
    </View>
  );
}

/* ───────────────────────── Chips / Pills ───────────────────────── */
export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} scaleTo={0.94}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18,
        backgroundColor: active ? colors.gold : colors.surface, borderWidth: 1, borderColor: active ? colors.gold : colors.border,
      }}>
      {icon && <Ionicons name={icon} size={14} color={active ? colors.onPrimary : colors.textSecondary} />}
      <Text style={{ color: active ? colors.onPrimary : colors.textSecondary, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </PressableScale>
  );
}

export function Pill({ label, tone = 'brand', icon }: { label: string; tone?: 'brand' | 'success' | 'error' | 'warning' | 'muted'; icon?: keyof typeof Ionicons.glyphMap }) {
  const { colors } = useTheme();
  const map = {
    brand: [colors.goldLight, colors.textGold], success: [colors.successLight, colors.success],
    error: [colors.errorLight, colors.error], warning: [colors.warningLight, colors.warning], muted: [colors.surfaceLight, colors.textSecondary],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 22, borderRadius: 11, backgroundColor: bg, alignSelf: 'flex-start' }}>
      {icon && <Ionicons name={icon} size={11} color={fg} />}
      <Text style={{ color: fg, fontSize: 11, fontWeight: '800' }}>{label}</Text>
    </View>
  );
}

/* ───────────────────────── Layout bits ───────────────────────── */
export function ScreenHeader({ title, subtitle, onBack, right }: { title: string; subtitle?: string; onBack?: () => void; right?: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {onBack && <IconButton icon="chevron-back" onPress={onBack} />}
      <View style={{ flex: 1 }}>
        <Text style={[Type.title, { color: colors.textPrimary }]} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={[Type.small, { color: colors.textSecondary, marginTop: 2 }]} numberOfLines={1}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, marginTop: 8 }}>
      <Text style={[Type.heading, { color: colors.textPrimary }]}>{title}</Text>
      {!!action && (
        <PressableScale onPress={onAction} haptic={false}>
          <Text style={{ color: colors.gold, fontWeight: '700', fontSize: 13 }}>{action}</Text>
        </PressableScale>
      )}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { colors } = useTheme();
  const s: ViewStyle = { backgroundColor: colors.surface, borderRadius: Radius.lg, padding: 16, borderWidth: 1, borderColor: colors.border };
  if (onPress) return <PressableScale onPress={onPress} style={[s, style]}>{children}</PressableScale>;
  return <View style={[s, style]}>{children}</View>;
}

export function EmptyState({ icon = 'sparkles-outline', title, subtitle, action, onAction }: {
  icon?: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string; action?: string; onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
        <Ionicons name={icon} size={32} color={colors.gold} />
      </View>
      <Text style={[Type.heading, { color: colors.textPrimary, textAlign: 'center' }]}>{title}</Text>
      {!!subtitle && <Text style={[Type.body, { color: colors.textSecondary, textAlign: 'center', marginTop: 6 }]}>{subtitle}</Text>}
      {!!action && <View style={{ marginTop: 18 }}><Button title={action} onPress={onAction} size="sm" full={false} /></View>}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState icon="cloud-offline-outline" title="Something went wrong" subtitle={message} action={onRetry ? 'Try again' : undefined} onAction={onRetry} />;
}

export function Skeleton({ height = 16, width = '100%', radius = 8, style }: { height?: number; width?: number | string; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const o = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 0.75, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(o, { toValue: 0.35, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [o]);
  return <Animated.View style={[{ height, width: width as any, borderRadius: radius, backgroundColor: colors.surfaceLight, opacity: o }, style]} />;
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View style={{ paddingHorizontal: 20, gap: 14 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Skeleton width={48} height={48} radius={24} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="55%" height={14} />
            <Skeleton width="85%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Staggered entrance — used once per screen load, never on every list row. */
export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Animated numeric counter (balance, win-rate). */
export function CountUp({ value, style, format = (n: number) => Math.round(n).toLocaleString() }: { value: number; style?: any; format?: (n: number) => string }) {
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(v));
    Animated.timing(anim, { toValue: value, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [value, anim]);
  return <Text style={style}>{format(shown)}</Text>;
}

/* ───────────────────────── Form field ───────────────────────── */
export function Field({
  label, icon, error, secure, right, style, ...rest
}: TextInputProps & { label?: string; icon?: keyof typeof Ionicons.glyphMap; error?: string | null; secure?: boolean; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {!!label && <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700', marginBottom: 6 }}>{label}</Text>}
      <View style={{
        flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: Radius.md, borderWidth: 1.5,
        borderColor: error ? colors.error : focus ? colors.gold : colors.border, paddingHorizontal: 14,
        minHeight: rest.multiline ? 96 : 52,
      }}>
        {icon && <Ionicons name={icon} size={18} color={focus ? colors.gold : colors.textTertiary} style={{ marginRight: 10 }} />}
        <TextInput
          {...rest}
          secureTextEntry={hidden}
          onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
          placeholderTextColor={colors.textTertiary}
          style={{ flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 12, textAlignVertical: rest.multiline ? 'top' : 'center', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) }}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.textTertiary} />
          </Pressable>
        )}
        {right}
      </View>
      {!!error && <Text style={{ color: colors.error, fontSize: 12, marginTop: 5 }}>{error}</Text>}
    </View>
  );
}

/* ───────────────────────── Bottom sheet ───────────────────────── */
export function Sheet({ visible, onClose, title, children, footer }: {
  visible: boolean; onClose: () => void; title?: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(500)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.spring(y, { toValue: 0, useNativeDriver: native, speed: 16, bounciness: 4 }),
        Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: native }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(y, { toValue: 500, duration: 200, useNativeDriver: native }),
        Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: native }),
      ]).start(() => setMounted(false));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) return null;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <TouchableWithoutFeedback onPress={onClose}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: fade }]} />
        </TouchableWithoutFeedback>
        <Animated.View style={{
          transform: [{ translateY: y }], backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28,
          maxHeight: '90%', paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderColor: colors.border,
        }}>
          <View style={{ alignItems: 'center', paddingTop: 10 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
          </View>
          {!!title && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 }}>
              <Text style={[Type.heading, { color: colors.textPrimary, fontSize: 20 }]}>{title}</Text>
              <IconButton icon="close" size={34} onPress={onClose} />
            </View>
          )}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 12 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer && <View style={{ paddingHorizontal: 20, paddingTop: 4 }}>{footer}</View>}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Segmented control (e.g. Posts | Matches | Ads). */
export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  const idx = Math.max(0, options.findIndex((o) => o.id === value));
  const x = useRef(new Animated.Value(idx)).current;
  const [w, setW] = useState(0);
  useEffect(() => { Animated.spring(x, { toValue: idx, useNativeDriver: native, speed: 20, bounciness: 3 }).start(); }, [idx, x]);
  const seg = w / options.length;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: colors.border }}>
      {w > 0 && (
        <Animated.View style={{
          position: 'absolute', top: 4, bottom: 4, left: 4, width: seg - 2 / options.length, borderRadius: 10, backgroundColor: colors.gold,
          transform: [{ translateX: x.interpolate({ inputRange: options.map((_, i) => i), outputRange: options.map((_, i) => i * seg) }) }],
        }} />
      )}
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => { tap(); onChange(o.id); }} style={{ flex: 1, height: 36, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: o.id === value ? colors.onPrimary : colors.textSecondary, fontWeight: '800', fontSize: 13 }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const useStyles = <T extends StyleSheet.NamedStyles<T>>(factory: (c: ReturnType<typeof useTheme>['colors']) => T) => {
  const { colors } = useTheme();
  return useMemo(() => StyleSheet.create(factory(colors)), [colors]); // eslint-disable-line react-hooks/exhaustive-deps
};

export const timeAgo = (iso?: string | Date | null): string => {
  if (!iso) return '';
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  const m = Math.floor(s / 60); if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24); if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
