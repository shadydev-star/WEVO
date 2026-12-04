import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../context/AuthContext';
import { openFromNotification, registerForPush } from '../push';

/** Mount once inside the providers: registers this device after sign-in and handles notification taps. */
export function PushRegistrar() {
  const { user } = useAuth();
  const uid = user?.id;

  useEffect(() => { if (uid) registerForPush(); }, [uid]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification.request.content.data));
    // app opened from a killed state by tapping a notification
    Notifications.getLastNotificationResponseAsync().then((r) => { if (r && uid) openFromNotification(r.notification.request.content.data); }).catch(() => {});
    return () => sub.remove();
  }, [uid]);

  return null;
}
