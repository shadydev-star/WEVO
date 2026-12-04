import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { api } from './api/client';

let current: string | null = null;

// While the app is open, in-app toasts (socket) already show the alert, so stay quiet in the foreground.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: false, shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

/** Asks permission, fetches the Expo push token and registers it with the backend. Never throws. */
export async function registerForPush(): Promise<string | null> {
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return null;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Wevo', importance: Notifications.AndroidImportance.MAX, lightColor: '#7B3CE2', vibrationPattern: [0, 200, 100, 200] });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return null;
    const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (!data) return null;
    await api.post('/settings/push-token', { token: data, platform: Platform.OS });
    current = data;
    return data;
  } catch {
    return null;   // Expo Go on Android (SDK 53+) can't receive remote push; use a development build
  }
}

export async function unregisterPush() {
  if (!current) return;
  const token = current; current = null;
  try { await api.del('/settings/push-token', { token }); } catch { /* offline — the backend prunes dead tokens */ }
}

/** Where a tapped notification should take the user. */
export function routeFor(data: any): string {
  if (data?.conversationId) return `/chat/${data.conversationId}`;
  if (data?.serverId) return `/server/${data.serverId}`;
  return '/(tabs)/notifications';
}

export function openFromNotification(data: any) { try { router.push(routeFor(data) as any); } catch { /* router not ready */ } }
