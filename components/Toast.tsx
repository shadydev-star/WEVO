import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

type Kind = 'success' | 'error' | 'info';
interface ToastItem { id: number; message: string; kind: Kind; onPress?: () => void }

const ToastContext = createContext<{ show: (m: string, kind?: Kind, onPress?: () => void) => void }>({ show: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [item, setItem] = useState<ToastItem | null>(null);
  const y = useRef(new Animated.Value(-120)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    Animated.timing(y, { toValue: -140, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start(() => setItem(null));
  }, [y]);

  const show = useCallback((message: string, kind: Kind = 'info', onPress?: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    setItem({ id: Date.now(), message, kind, onPress });
    y.setValue(-140);
    Animated.spring(y, { toValue: 0, useNativeDriver: Platform.OS !== 'web', speed: 14, bounciness: 6 }).start();
    timer.current = setTimeout(hide, 3200);
  }, [y, hide]);

  const tone = item?.kind === 'success' ? colors.success : item?.kind === 'error' ? colors.error : colors.gold;
  const icon = item?.kind === 'success' ? 'checkmark-circle' : item?.kind === 'error' ? 'alert-circle' : 'notifications';

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {item && (
        <Animated.View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8, transform: [{ translateY: y }] }]}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => { item.onPress?.(); hide(); }}
            style={[styles.toast, { backgroundColor: colors.surfaceLight, borderColor: tone }]}
          >
            <Ionicons name={icon as any} size={20} color={tone} />
            <Text style={[styles.text, { color: colors.textPrimary }]} numberOfLines={3}>{item.message}</Text>
          </TouchableOpacity>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, zIndex: 9999, alignItems: 'center' },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 16,
    borderRadius: 16, borderWidth: 1, maxWidth: 520, width: '100%',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10,
  },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
});
