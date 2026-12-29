import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Sora_600SemiBold, Sora_700Bold } from '@expo-google-fonts/sora';
import { PaystackModalHost } from 'react-native-paystack-modal';

import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NavProvider, useNav, Route } from './context/NavContext';
import { RealtimeProvider, useRealtime } from './context/RealtimeContext';
import { ToastProvider } from './components/Toast';
import TabBar from './components/TabBar';
import Logo from './components/Logo';
import Glow from './components/Glow';

import WelcomeScreen from './screens/WelcomeScreen';
import AuthScreen from './screens/AuthScreen';
import LockScreen from './screens/LockScreen';
import ProfileScreen from './screens/ProfileScreen';
import UserProfileScreen from './screens/UserProfileScreen';
import ChatScreen from './screens/ChatScreen';
import ChatRoomScreen from './screens/ChatRoomScreen';
import ServersScreen from './screens/ServersScreen';
import ServerDetailScreen from './screens/ServerDetailScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import SettingsScreen from './screens/SettingsScreen';
import WalletScreen from './screens/WalletScreen';
import SecurityScreen from './screens/SecurityScreen';
import ModerationScreen from './screens/ModerationScreen';
import BlockedScreen from './screens/BlockedScreen';
import PostDetailScreen from './screens/PostDetailScreen';
import LegalScreen from './screens/LegalScreen';

const native = Platform.OS !== 'web';

/** Slides a pushed screen in over the tabs. */
function Overlay({ route, depth }: { route: Route; depth: number }) {
  const { colors } = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 20, bounciness: 2 }).start(); }, [v]);

  const p = route.params || {};
  let body: React.ReactNode = null;
  switch (route.name) {
    case 'UserProfile': body = <UserProfileScreen userId={p.userId} />; break;
    case 'ChatRoom': body = <ChatRoomScreen gameId={p.gameId} serverId={p.serverId} title={p.title} />; break;
    case 'ServerDetail': body = <ServerDetailScreen serverId={p.serverId} />; break;
    case 'Wallet': body = <WalletScreen />; break;
    case 'Security': body = <SecurityScreen />; break;
    case 'Moderation': body = <ModerationScreen />; break;
    case 'Blocked': body = <BlockedScreen />; break;
    case 'PostDetail': body = <PostDetailScreen postId={p.postId} focusComments={p.focusComments} />; break;
    case 'Legal': body = <LegalScreen kind={p.kind} />; break;
  }
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, {
        backgroundColor: colors.background, zIndex: depth, opacity: v,
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }],
      }]}
    >
      {body}
    </Animated.View>
  );
}

function Main() {
  const { colors } = useTheme();
  const { tab, setTab, stack, pop } = useNav();
  const { unread, totalChatUnread } = useRealtime();

  useEffect(() => {
    if (Platform.OS === 'web') return; // BackHandler is Android/iOS only
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 0) { pop(); return true; }
      if (tab !== 'Profile') { setTab('Profile'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop, setTab]);

  const Screen =
    tab === 'Profile' ? ProfileScreen :
    tab === 'Chat' ? ChatScreen :
    tab === 'Servers' ? ServersScreen :
    tab === 'Notifications' ? NotificationsScreen : SettingsScreen;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1 }}>
        <Screen />
        {stack.map((r, i) => <Overlay key={r.key} route={r} depth={10 + i} />)}
      </View>
      {stack.length === 0 && (
        <TabBar
          active={tab}
          onChange={setTab}
          badges={{ Notifications: unread, Chat: totalChatUnread }}
        />
      )}
    </View>
  );
}

function Splash() {
  return (
    <View style={{ flex: 1, backgroundColor: '#05030D', alignItems: 'center', justifyContent: 'center' }}>
      <Glow size={380} opacity={0.4} style={{ position: 'absolute' }} />
      <Logo size={190} />
    </View>
  );
}

function Root() {
  const { user, booting, biometric } = useAuth();
  const { isDark, colors } = useTheme();
  const [stage, setStage] = useState<'welcome' | 'login' | 'register'>('welcome');

  useEffect(() => { if (!user) setStage('welcome'); }, [user]);

  let content: React.ReactNode;
  let forceLight = false;
  if (booting) { content = <Splash />; forceLight = true; }
  else if (!user) {
    forceLight = true; // welcome + auth are always dark-branded
    content = stage === 'welcome'
      ? <WelcomeScreen onCreate={() => setStage('register')} onSignIn={() => setStage('login')} />
      : <AuthScreen key={stage} initial={stage} onBack={() => setStage('welcome')} />;
  } else if (biometric.locked) { content = <LockScreen />; forceLight = true; }
  else content = <Main />;

  return (
    <View style={[{ flex: 1, backgroundColor: forceLight ? '#05030D' : colors.background }, Platform.OS === 'web' ? ({ minHeight: '100vh' } as any) : null]}>
      <StatusBar style={forceLight || isDark ? 'light' : 'dark'} />
      {content}
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Sora_600SemiBold, Sora_700Bold });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: '#05030D' }} />;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <NavProvider>
              <RealtimeProvider>
                <Root />
                {/* Paystack modal host is native-only (WebView-based). On web, checkout opens in a new tab. */}
                {Platform.OS !== 'web' && <PaystackModalHost />}
              </RealtimeProvider>
            </NavProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}