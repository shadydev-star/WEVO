import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Screen } from '../../src/components/Screen';
import { Header, SectionTitle } from '../../src/components/Header';
import { Card } from '../../src/components/Card';
import { Row } from '../../src/components/Row';
import { Sheet } from '../../src/components/Sheet';
import { Input } from '../../src/components/Input';
import { Button } from '../../src/components/Button';
import { Confirm } from '../../src/components/Dialogs';
import { useToast } from '../../src/components/Toast';
import { biometricAvailable, biometricEnabled, setBiometricEnabled } from '../../src/components/AppLock';
import { useSettings } from '../../src/hooks/useSettings';
import { useAuth } from '../../src/context/AuthContext';
import { useTheme } from '../../src/theme/ThemeContext';
import { api } from '../../src/api/client';

type Mode = null | 'pin' | 'removePin' | '2fa' | 'disable2fa' | 'delete';

export default function Security() {
  const { colors } = useTheme(); const toast = useToast(); const { signOut, patchUser } = useAuth();
  const st = useSettings();
  const [mode, setMode] = useState<Mode>(null);
  const [bio, setBio] = useState(false); const [bioOk, setBioOk] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [pin, setPin] = useState(''); const [cur, setCur] = useState('');
  const [code, setCode] = useState(''); const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [pw, setPw] = useState('');
  const hasPin = !!st.data?.hasPin; const has2fa = !!st.data?.twoFAEnabled;

  useEffect(() => { biometricAvailable().then(setBioOk); biometricEnabled().then(setBio); }, []);
  const close = () => { setMode(null); setErr(null); setPin(''); setCur(''); setCode(''); setPw(''); setSetup(null); };
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true); setErr(null);
    try { await fn(); toast.show({ title: ok, type: 'success' }); close(); st.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const open2fa = async () => {
    setMode('2fa'); setBusy(true);
    try { setSetup(await api.post('/settings/2fa/setup')); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Screen header={<Header title="Security" subtitle="Protect your account and coins" />}>
      <SectionTitle title="Wallet PIN" />
      <Card padded={false}>
        <Row icon="keypad" title={hasPin ? 'Change PIN' : 'Set a PIN'} subtitle="Required for withdrawals and transfers" onPress={() => setMode('pin')} value={hasPin ? 'On' : 'Off'} last={!hasPin} />
        {hasPin && <Row icon="close-circle" title="Remove PIN" danger onPress={() => setMode('removePin')} last />}
      </Card>

      <SectionTitle title="Sign-in protection" />
      <Card padded={false}>
        <Row icon="shield-checkmark" title="Two-factor authentication" subtitle="Authenticator app code at sign-in" value={has2fa ? 'On' : 'Off'} onPress={() => (has2fa ? setMode('disable2fa') : open2fa())} tint={colors.success} last={Platform.OS === 'web' || !bioOk} />
        {Platform.OS !== 'web' && bioOk && <Row icon="finger-print" title="Biometric app lock" subtitle="Face ID / fingerprint when opening the app" toggle={bio} onToggle={async (v) => { await setBiometricEnabled(v); setBio(v); }} last />}
      </Card>

      <SectionTitle title="Danger zone" />
      <Card padded={false}><Row icon="trash" title="Delete account" subtitle="Permanently remove your account" danger onPress={() => setMode('delete')} last /></Card>

      <Sheet visible={mode === 'pin'} onClose={close} title={hasPin ? 'Change PIN' : 'Set a PIN'} subtitle="4–6 digits">
        {hasPin && <Input label="Current PIN" value={cur} onChangeText={(t) => setCur(t.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={6} />}
        <Input label="New PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={6} error={err} />
        <Button title="Save PIN" loading={busy} disabled={pin.length < 4 || (hasPin && cur.length < 4)} onPress={() => run(async () => { await api.post('/settings/pin', { pin, currentPin: cur }); patchUser({ hasPin: true }); }, 'PIN saved')} />
      </Sheet>

      <Sheet visible={mode === 'removePin'} onClose={close} title="Remove PIN" subtitle="Enter your PIN to confirm">
        <Input label="PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} keyboardType="number-pad" secureTextEntry maxLength={6} error={err} />
        <Button title="Remove PIN" variant="danger" loading={busy} disabled={pin.length < 4} onPress={() => run(async () => { await api.del('/settings/pin', { pin }); patchUser({ hasPin: false }); }, 'PIN removed')} />
      </Sheet>

      <Sheet visible={mode === '2fa'} onClose={close} title="Set up two-factor" subtitle="Add this key to Google Authenticator, Authy or 1Password">
        {setup && <>
          <Card style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 6 }}>SECRET KEY</Text>
            <Text selectable style={{ color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: 1.5 }}>{setup.secret.match(/.{1,4}/g)?.join(' ')}</Text>
            <View style={{ marginTop: 12 }}><Button title="Copy key" variant="secondary" size="sm" icon="copy" onPress={async () => { await Clipboard.setStringAsync(setup.secret); toast.show({ title: 'Copied', type: 'success' }); }} /></View>
          </Card>
          <Input label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} error={err} />
          <Button title="Enable" loading={busy} disabled={code.length !== 6} onPress={() => run(async () => { await api.post('/settings/2fa/enable', { code }); patchUser({ twoFAEnabled: true }); }, '2FA enabled')} />
        </>}
        {!setup && !!err && <Text style={{ color: colors.danger }}>{err}</Text>}
      </Sheet>

      <Sheet visible={mode === 'disable2fa'} onClose={close} title="Disable two-factor" subtitle="Enter a current code">
        <Input label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} error={err} />
        <Button title="Disable" variant="danger" loading={busy} disabled={code.length !== 6} onPress={() => run(async () => { await api.post('/settings/2fa/disable', { code }); patchUser({ twoFAEnabled: false }); }, '2FA disabled')} />
      </Sheet>

      <Sheet visible={mode === 'delete'} onClose={close} title="Delete account" subtitle="This cannot be undone. Withdraw or spend your coins first.">
        <Input label="Password" value={pw} onChangeText={setPw} secureTextEntry error={err} />
        <Button title="Delete my account" variant="danger" loading={busy} disabled={!pw} onPress={async () => { setBusy(true); setErr(null); try { await api.post('/settings/delete-account', { password: pw }); close(); await signOut(); router.replace('/'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }} />
      </Sheet>
    </Screen>
  );
}
