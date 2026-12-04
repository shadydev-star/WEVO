import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Logo from '../components/Logo';
import Glow from '../components/Glow';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { Fonts } from '../styles/tokens';

/** Shown when biometric unlock is enabled and the app was backgrounded / freshly opened. */
export default function LockScreen() {
  const { biometric, signOut } = useAuth();
  useEffect(() => { biometric.unlock(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: '#05030D', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <LinearGradient colors={['#0C0620', '#05030D']} style={StyleSheet.absoluteFill} />
      <Glow size={420} opacity={0.4} style={{ position: 'absolute' }} />
      <Logo size={150} />
      <Text style={{ color: '#fff', fontFamily: Fonts.display, fontSize: 24, marginTop: 24 }}>WEVO is locked</Text>
      <Text style={{ color: '#A99FC6', marginTop: 6, marginBottom: 28, textAlign: 'center' }}>Use Face ID, fingerprint or your device passcode to continue.</Text>
      <Button title="Unlock" icon="finger-print" onPress={() => biometric.unlock()} full={false} />
      <View style={{ height: 10 }} />
      <Button title="Sign out" variant="ghost" size="sm" onPress={signOut} full={false} />
    </View>
  );
}
