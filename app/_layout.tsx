import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { PushRegistrar } from '../src/components/PushRegistrar';
import { LiveProvider } from '../src/context/LiveContext';
import { ToastProvider } from '../src/components/Toast';
import { AppLock } from '../src/components/AppLock';
import { Splash } from '../src/components/Splash';

function Gate() {
  const { user, loading } = useAuth();
  const { colors } = useTheme();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const top = segments[0] as string | undefined;
    const inAuth = top === '(auth)' || top === undefined || (top as string) === 'index';
    if (!user && !inAuth) router.replace('/');
    if (user && inAuth) router.replace('/(tabs)/profile');
  }, [user, loading, segments]);

  if (loading) return <Splash />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="advertise" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      <AppLock />
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <LiveProvider>
                <PushRegistrar />
                <Gate />
              </LiveProvider>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
