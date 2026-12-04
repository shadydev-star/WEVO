import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Logo from '../components/Logo';
import Glow from '../components/Glow';
import { Button, Field, IconButton, PressableScale, notifyHaptic } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { Fonts, Type } from '../styles/tokens';

const C = { bg: '#05030D', text: '#FFFFFF', sub: '#A99FC6', brand: '#8B5CF6', soft: '#C4B5FD', err: '#FF5C6C' };

export default function AuthScreen({ initial, onBack }: { initial: 'login' | 'register'; onBack: () => void }) {
  const { signIn, signUp } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'login' | 'register'>(initial);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (mode === 'register') {
      if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) return setError('Username: 3–30 letters, numbers or underscores.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setError('Enter a valid email address.');
      if (password.length < 8) return setError('Password must be at least 8 characters.');
    } else if (!identifier.trim() || !password) {
      return setError('Enter your email (or username) and password.');
    }
    setBusy(true);
    try {
      if (mode === 'register') await signUp(username.trim(), email.trim(), password);
      else {
        const r = await signIn(identifier.trim(), password, needOtp ? otp : undefined);
        if (r.requires2FA) { setNeedOtp(true); setBusy(false); return; }
      }
      notifyHaptic('success');
    } catch (e: any) {
      notifyHaptic('error');
      setError(e.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const flip = () => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); setNeedOtp(false); setOtp(''); };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <LinearGradient colors={['#0C0620', '#05030D']} style={StyleSheet.absoluteFill} />
      <Glow size={380} opacity={0.35} style={{ position: 'absolute', top: -80, alignSelf: 'center' }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton icon="chevron-back" onPress={needOtp ? () => { setNeedOtp(false); setOtp(''); } : onBack} />
          </View>

          <View style={{ alignItems: 'center', marginTop: 8, marginBottom: 28 }}>
            <Logo size={120} />
            <Text style={{ color: C.text, fontFamily: Fonts.display, fontSize: 28, marginTop: 18, letterSpacing: -0.5 }}>
              {needOtp ? 'Two-step check' : mode === 'login' ? 'Welcome back' : 'Join WEVO'}
            </Text>
            <Text style={{ color: C.sub, ...Type.body, marginTop: 4, textAlign: 'center' }}>
              {needOtp ? 'Enter the 6-digit code from your authenticator app.' : mode === 'login' ? 'Sign in to pick up where you left off.' : 'Create your player profile in under a minute.'}
            </Text>
          </View>

          <View style={{ width: '100%', maxWidth: 460, alignSelf: 'center' }}>
            {needOtp ? (
              <Field label="Authentication code" icon="keypad-outline" value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={6} placeholder="123456" autoFocus />
            ) : mode === 'login' ? (
              <>
                <Field label="Email or username" icon="person-outline" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="you@example.com" />
                <Field label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secure placeholder="Your password" onSubmitEditing={submit} returnKeyType="go" />
              </>
            ) : (
              <>
                <Field label="Username" icon="at-outline" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="ShadowGamer" />
                <Field label="Email" icon="mail-outline" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="you@example.com" />
                <Field label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secure placeholder="At least 8 characters" onSubmitEditing={submit} returnKeyType="go" />
              </>
            )}

            {!!error && (
              <View style={{ backgroundColor: '#FF5C6C1F', borderRadius: 12, padding: 12, marginBottom: 14 }}>
                <Text style={{ color: C.err, fontSize: 13, fontWeight: '600' }}>{error}</Text>
              </View>
            )}

            <Button title={needOtp ? 'Verify & sign in' : mode === 'login' ? 'Sign in' : 'Create account'} onPress={submit} loading={busy} />

            {!needOtp && (
              <PressableScale onPress={flip} haptic={false} style={{ alignItems: 'center', paddingVertical: 20 }}>
                <Text style={{ color: C.sub, fontSize: 14 }}>
                  {mode === 'login' ? 'New here? ' : 'Already have an account? '}
                  <Text style={{ color: C.soft, fontWeight: '800' }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Text>
                </Text>
              </PressableScale>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
