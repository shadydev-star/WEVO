import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, ThemeType, LightColors, DarkColors, GoldColors } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, Button, Card, Chip, Coins, ListSkeleton, PressableScale, ScreenHeader, SectionHeader, Sheet, Pill } from '../components/ui';
import EditProfileSheet from '../components/EditProfileSheet';
import { useToast } from '../components/Toast';
import { PRIVACY_URL, REGIONS, SUPPORT_EMAIL, TERMS_URL } from '../constants/config';
import type { NotificationPrefs, Settings } from '../types';

const THEMES: { id: ThemeType; label: string; palette: typeof DarkColors }[] = [
  { id: 'dark', label: 'Violet', palette: DarkColors },
  { id: 'light', label: 'Light', palette: LightColors },
  { id: 'gold', label: 'Gold', palette: GoldColors },
];

const NOTIF_ROWS: { key: keyof NotificationPrefs; label: string; sub: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'push', label: 'Push & in-app alerts', sub: 'Master switch for live alerts', icon: 'notifications-outline' },
  { key: 'sound', label: 'Sound & haptics', sub: 'Feedback when something arrives', icon: 'volume-medium-outline' },
  { key: 'matchInvites', label: 'Match invites', sub: 'Challenges and ready alerts', icon: 'flash-outline' },
  { key: 'coinAlerts', label: 'Coin transactions', sub: 'Deposits, transfers and payouts', icon: 'wallet-outline' },
  { key: 'social', label: 'Likes, comments & follows', sub: 'Activity on your profile', icon: 'heart-outline' },
  { key: 'serverEvents', label: 'Server events', sub: 'Tournaments and schedules', icon: 'calendar-outline' },
  { key: 'winner', label: 'Results & badges', sub: 'Winner declared, achievements', icon: 'trophy-outline' },
];

function Row({ icon, label, sub, right, onPress, danger }: { icon: keyof typeof Ionicons.glyphMap; label: string; sub?: string; right?: React.ReactNode; onPress?: () => void; danger?: boolean }) {
  const { colors } = useTheme();
  const inner = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: danger ? colors.errorLight : colors.goldLight, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={19} color={danger ? colors.error : colors.gold} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: danger ? colors.error : colors.textPrimary, fontWeight: '700', fontSize: 15 }}>{label}</Text>
        {!!sub && <Text style={{ color: colors.textTertiary, fontSize: 12, marginTop: 1 }}>{sub}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} /> : null)}
    </View>
  );
  return onPress ? <PressableScale onPress={onPress} haptic={false} scaleTo={0.985}>{inner}</PressableScale> : inner;
}

const Group = ({ children }: { children: React.ReactNode }) => <Card style={{ paddingVertical: 4, paddingHorizontal: 14 }}>{children}</Card>;

export default function SettingsScreen() {
  const { colors, theme, setTheme } = useTheme();
  const { user, signOut, biometric } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try { const r = await api.get('/api/profile/settings'); setSettings(r.data.settings); } catch (e: any) { toast.show(e.message, 'error'); }
    finally { setLoading(false); setRefreshing(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const save = async (patch: any, optimistic: (s: Settings) => Settings) => {
    const prev = settings;
    if (prev) setSettings(optimistic(prev));
    try { const r = await api.patch('/api/profile/settings', patch); setSettings(r.data.settings); }
    catch (e: any) { setSettings(prev); toast.show(e.message, 'error'); }
  };

  const toggleNotif = (key: keyof NotificationPrefs, v: boolean) =>
    save({ notifications: { [key]: v } }, (s) => ({ ...s, notifications: { ...s.notifications, [key]: v } }));

  const sw = (value: boolean, onChange: (v: boolean) => void, disabled?: boolean) => (
    <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.gold, false: colors.border }} thumbColor="#fff" />
  );

  const toggleBio = async (v: boolean) => {
    const ok = await biometric.setEnabled(v);
    if (!ok && v) toast.show('Biometric check was cancelled.', 'error');
  };

  const logout = () => Alert.alert('Sign out?', 'You’ll need to sign in again on this device.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: signOut },
  ]);

  const challengeLabel = { everyone: 'Everyone', followers: 'People I follow', nobody: 'Nobody' } as const;
  const open = (url: string) => url && Linking.openURL(url).catch(() => toast.show('Could not open link', 'error'));

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}>
        {/* account card */}
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }} onPress={() => setEditOpen(true)}>
          <Avatar uri={user?.photoUrl} name={user?.username} size={56} ring />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 17 }}>{user?.username}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{user?.email}</Text>
          </View>
          <Ionicons name="create-outline" size={20} color={colors.gold} />
        </Card>

        <Card style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} onPress={() => nav.push('Wallet')}>
          <View><Text style={{ color: colors.textTertiary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>COIN WALLET</Text><View style={{ marginTop: 4 }}><Coins amount={user?.coinBalance ?? 0} size={20} /></View></View>
          <Pill label="Manage" tone="brand" icon="wallet" />
        </Card>

        {(user?.role === 'MODERATOR' || user?.role === 'ADMIN') && (
          <>
            <SectionHeader title="Staff" />
            <Group><Row icon="shield-checkmark-outline" label="Moderation queue" sub="Verify results, handle reports" onPress={() => nav.push('Moderation')} /></Group>
          </>
        )}

        <SectionHeader title="Appearance" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {THEMES.map((t) => (
            <PressableScale key={t.id} onPress={() => setTheme(t.id)} style={{ flex: 1 }}>
              <View style={{ borderRadius: 18, padding: 10, backgroundColor: colors.surface, borderWidth: 2, borderColor: theme === t.id ? colors.gold : colors.border, alignItems: 'center' }}>
                <View style={{ width: '100%', height: 54, borderRadius: 12, backgroundColor: t.palette.background, borderWidth: 1, borderColor: t.palette.border, padding: 8, justifyContent: 'space-between' }}>
                  <View style={{ width: '60%', height: 6, borderRadius: 3, backgroundColor: t.palette.textSecondary }} />
                  <View style={{ width: 26, height: 12, borderRadius: 6, backgroundColor: t.palette.gold }} />
                </View>
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 13, marginTop: 8 }}>{t.label}</Text>
              </View>
            </PressableScale>
          ))}
        </View>

        <SectionHeader title="Notifications" />
        {loading || !settings ? <ListSkeleton rows={3} /> : (
          <Group>
            {NOTIF_ROWS.map((r) => <Row key={r.key} icon={r.icon} label={r.label} sub={r.sub} right={sw(settings.notifications[r.key], (v) => toggleNotif(r.key, v))} />)}
          </Group>
        )}

        <SectionHeader title="Privacy" />
        {settings && (
          <Group>
            <Row icon="eye-outline" label="Show my coin balance" sub="Visible on your public profile" right={sw(settings.privacy.showBalance, (v) => save({ privacy: { showBalance: v } }, (s) => ({ ...s, privacy: { ...s.privacy, showBalance: v } })))} />
            <View style={{ paddingVertical: 12 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15, marginBottom: 10 }}>Who can challenge me</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {(['everyone', 'followers', 'nobody'] as const).map((k) => (
                  <Chip key={k} label={challengeLabel[k]} active={settings.privacy.challengeFrom === k} onPress={() => save({ privacy: { challengeFrom: k } }, (s) => ({ ...s, privacy: { ...s.privacy, challengeFrom: k } }))} />
                ))}
              </View>
            </View>
            <Row icon="ban-outline" label="Blocked players" onPress={() => nav.push('Blocked')} />
          </Group>
        )}

        <SectionHeader title="Security" />
        <Group>
          <Row icon="finger-print" label="Face ID / fingerprint" sub={biometric.available ? 'Lock the app when you leave it' : 'Not available on this device'}
            right={sw(biometric.enabled, toggleBio, !biometric.available)} />
          <Row icon="keypad-outline" label="Transaction PIN" sub={user?.hasPin ? 'Required for withdrawals & transfers' : 'Not set'} onPress={() => nav.push('Security')} />
          <Row icon="shield-half-outline" label="Two-factor authentication" sub={user?.twoFAEnabled ? 'On' : 'Off'} onPress={() => nav.push('Security')} />
          <Row icon="key-outline" label="Change password" onPress={() => nav.push('Security')} />
        </Group>

        <SectionHeader title="Server preferences" />
        {settings && <Group><Row icon="globe-outline" label="Matchmaking region" sub={settings.region} onPress={() => setRegionOpen(true)} /></Group>}

        <SectionHeader title="Help" />
        <Group>
          <Row icon="help-circle-outline" label="Help & support" sub={SUPPORT_EMAIL} onPress={() => setHelpOpen(true)} />
          <Row
            icon="document-text-outline"
            label="Terms of service"
            onPress={() => (TERMS_URL ? open(TERMS_URL) : nav.push('Legal', { kind: 'terms' }))}
          />
          <Row
            icon="lock-closed-outline"
            label="Privacy policy"
            onPress={() => (PRIVACY_URL ? open(PRIVACY_URL) : nav.push('Legal', { kind: 'privacy' }))}
          />
        </Group>

        <View style={{ marginTop: 24 }}><Button title="Sign out" icon="log-out-outline" variant="outline" onPress={logout} /></View>
        <Text style={{ color: colors.textTertiary, textAlign: 'center', fontSize: 12, marginTop: 16 }}>WEVO · v1.1.0</Text>
      </ScrollView>

      <EditProfileSheet visible={editOpen} onClose={() => setEditOpen(false)} />
      <Sheet visible={regionOpen} onClose={() => setRegionOpen(false)} title="Matchmaking region">
        {REGIONS.map((r) => (
          <PressableScale key={r} onPress={() => { save({ region: r }, (s) => ({ ...s, region: r })); setRegionOpen(false); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: settings?.region === r ? '800' : '500' }}>{r}</Text>
            {settings?.region === r && <Ionicons name="checkmark-circle" size={20} color={colors.gold} />}
          </PressableScale>
        ))}
      </Sheet>
      <Sheet visible={helpOpen} onClose={() => setHelpOpen(false)} title="Help & support">
        <Text style={{ color: colors.textSecondary, lineHeight: 21, marginBottom: 16 }}>Disputes about a match? Open the match chat and tap “Dispute result” so a moderator can review it. For anything else, reach our team:</Text>
        <Button title={`Email ${SUPPORT_EMAIL}`} icon="mail-outline" onPress={() => open(`mailto:${SUPPORT_EMAIL}?subject=WEVO%20support`)} />
      </Sheet>
    </View>
  );
}