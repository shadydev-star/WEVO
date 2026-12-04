import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api, saveTokens } from '../services/api';
import { Button, Card, Field, IconButton, Pill, Sheet, notifyHaptic } from '../components/ui';
import { useToast } from '../components/Toast';
import { Type } from '../styles/tokens';

type Panel = 'pin' | 'password' | '2fa-setup' | '2fa-disable' | null;

export default function SecurityScreen() {
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);

  // forms
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [newPw, setNewPw] = useState('');
  const [otp, setOtp] = useState('');
  const [secret, setSecret] = useState<{ secret: string; url: string } | null>(null);

  const reset = () => { setPassword(''); setPin(''); setNewPw(''); setOtp(''); setSecret(null); };
  const close = () => { setPanel(null); reset(); };
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); notifyHaptic('success'); toast.show(ok, 'success'); await refreshUser(); close(); }
    catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  const savePin = () => run(() => api.post('/api/auth/pin', { password, pin }), 'Transaction PIN saved');
  const removePin = () => run(() => api.post('/api/auth/pin', { password, pin: null }), 'PIN removed');
  const changePw = () => run(async () => {
    const r = await api.post('/api/auth/change-password', { currentPassword: password, newPassword: newPw });
    await saveTokens({ accessToken: r.accessToken, refreshToken: r.refreshToken });
  }, 'Password updated');

  const startSetup = async () => {
    reset(); setBusy(true);
    try { const r = await api.post('/api/auth/2fa/setup'); setSecret({ secret: r.secret, url: r.otpauthUrl }); setPanel('2fa-setup'); }
    catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };
  const enable2FA = () => run(() => api.post('/api/auth/2fa/enable', { otp }), 'Two-factor authentication is on');
  const disable2FA = () => run(() => api.post('/api/auth/2fa/disable', { password, otp }), 'Two-factor authentication is off');

  const item = (icon: keyof typeof Ionicons.glyphMap, title: string, sub: string, on: boolean | null, label: string, onPress: () => void) => (
    <Card style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={22} color={colors.gold} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>{title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2, lineHeight: 18 }}>{sub}</Text>
        </View>
        {on !== null && <Pill label={on ? 'ON' : 'OFF'} tone={on ? 'success' : 'muted'} />}
      </View>
      <View style={{ marginTop: 14 }}><Button title={label} size="sm" variant="soft" onPress={onPress} loading={busy && panel === null} /></View>
    </Card>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={[Type.title, { color: colors.textPrimary }]}>Security</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
        {item('keypad-outline', 'Transaction PIN', 'A 4–6 digit PIN asked for before withdrawals, transfers and ad payments.', !!user?.hasPin, user?.hasPin ? 'Change PIN' : 'Set a PIN', () => { reset(); setPanel('pin'); })}
        {user?.hasPin && <Button title="Remove PIN" variant="ghost" size="sm" onPress={() => Alert.alert('Remove PIN?', 'Your wallet will be less protected.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { reset(); setPanel('pin'); setPin(''); } }])} style={{ marginTop: -4, marginBottom: 12 }} />}
        {item('shield-half-outline', 'Two-factor authentication', 'Require a 6-digit code from an authenticator app (Google Authenticator, Authy, 1Password…) when signing in.', !!user?.twoFAEnabled, user?.twoFAEnabled ? 'Turn off' : 'Set up', () => (user?.twoFAEnabled ? (reset(), setPanel('2fa-disable')) : startSetup()))}
        {item('key-outline', 'Password', 'Changing your password signs you out of other devices.', null, 'Change password', () => { reset(); setPanel('password'); })}
      </ScrollView>

      {/* PIN */}
      <Sheet visible={panel === 'pin'} onClose={close} title={user?.hasPin ? 'Change or remove PIN' : 'Set transaction PIN'}
        footer={<View style={{ gap: 8 }}><Button title="Save PIN" onPress={savePin} loading={busy} disabled={!/^\d{4,6}$/.test(pin) || !password} />{user?.hasPin && <Button title="Remove PIN" variant="ghost" size="sm" onPress={removePin} disabled={!password} />}</View>}>
        <Field label="New PIN (4–6 digits)" icon="keypad-outline" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secure maxLength={6} />
        <Field label="Account password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secure />
      </Sheet>

      {/* Password */}
      <Sheet visible={panel === 'password'} onClose={close} title="Change password" footer={<Button title="Update password" onPress={changePw} loading={busy} disabled={!password || newPw.length < 8} />}>
        <Field label="Current password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secure />
        <Field label="New password" icon="key-outline" value={newPw} onChangeText={setNewPw} secure placeholder="At least 8 characters" />
      </Sheet>

      {/* 2FA setup */}
      <Sheet visible={panel === '2fa-setup'} onClose={close} title="Set up two-factor" footer={<Button title="Verify & turn on" onPress={enable2FA} loading={busy} disabled={otp.length !== 6} />}>
        <Text style={{ color: colors.textSecondary, lineHeight: 21, marginBottom: 14 }}>1. Add this key to your authenticator app (choose “enter a setup key”, time-based).</Text>
        <Card style={{ marginBottom: 12, backgroundColor: colors.surfaceLight }}>
          <Text selectable style={{ color: colors.textPrimary, fontFamily: undefined, fontWeight: '800', fontSize: 17, letterSpacing: 2, textAlign: 'center' }}>{secret?.secret.match(/.{1,4}/g)?.join(' ')}</Text>
        </Card>
        <Button title="Open in authenticator app" icon="open-outline" variant="outline" size="sm" onPress={() => secret && Linking.openURL(secret.url).catch(() => toast.show('No authenticator app found — enter the key manually.', 'info'))} style={{ marginBottom: 16 }} />
        <Text style={{ color: colors.textSecondary, lineHeight: 21, marginBottom: 10 }}>2. Enter the 6-digit code it shows.</Text>
        <Field value={otp} onChangeText={(t) => setOtp(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} placeholder="123456" icon="keypad-outline" />
      </Sheet>

      {/* 2FA disable */}
      <Sheet visible={panel === '2fa-disable'} onClose={close} title="Turn off two-factor" footer={<Button title="Turn off" variant="danger" onPress={disable2FA} loading={busy} disabled={!password || otp.length !== 6} />}>
        <Field label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secure />
        <Field label="Authenticator code" icon="keypad-outline" value={otp} onChangeText={(t) => setOtp(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
      </Sheet>
    </View>
  );
}
