import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Button, Card, EmptyState, IconButton, ListSkeleton, PressableScale, Sheet, Field } from '../components/ui';
import ProfileHeader, { Stat } from '../components/ProfileHeader';
import PostCard from '../components/PostCard';
import ChallengeSheet from '../components/ChallengeSheet';
import { useToast } from '../components/Toast';
import { Type } from '../styles/tokens';
import type { Post, User } from '../types';

export default function UserProfileScreen({ userId }: { userId: string }) {
  const { colors } = useTheme();
  const { user: meUser } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();

  const [u, setU] = useState<User | null>(null);
  const [following, setFollowing] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const [p, po] = await Promise.all([api.get(`/api/profile/${userId}`), api.get(`/api/profile/${userId}/posts`)]);
      setU(p.data.user); setFollowing(p.data.isFollowing); setPosts(po.data.posts); setError(null);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  const toggleFollow = async () => {
    const next = !following;
    setFollowing(next);
    setU((x) => x && { ...x, followerCount: (x.followerCount || 0) + (next ? 1 : -1) });
    try { next ? await api.post(`/api/profile/${userId}/follow`) : await api.del(`/api/profile/${userId}/follow`); }
    catch (e: any) { setFollowing(!next); toast.show(e.message, 'error'); load(true); }
  };

  const block = () => Alert.alert(`Block ${u?.username}?`, 'They won’t be able to challenge, follow or send you coins.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Block', style: 'destructive', onPress: async () => {
      try { await api.post(`/api/profile/${userId}/block`); toast.show('Player blocked', 'success'); nav.pop(); } catch (e: any) { toast.show(e.message, 'error'); }
    } },
  ]);

  const report = async () => {
    if (!reason.trim()) return toast.show('Tell us what happened.', 'error');
    try { await api.post('/api/moderation/report', { reportedId: userId, reason: reason.trim() }); toast.show('Report sent to moderators', 'success'); setReportOpen(false); setReason(''); }
    catch (e: any) { toast.show(e.message, 'error'); }
  };

  const menu = () => Alert.alert(u?.username || 'Player', undefined, [
    { text: 'Report player', onPress: () => setReportOpen(true) },
    { text: 'Block player', style: 'destructive', onPress: block },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const isMe = meUser?.id === userId;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={loading ? [] : posts}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={u ? (
          <View>
            <ProfileHeader user={u} topInset={insets.top + 40}>
              {!isMe && (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                  <Button title={following ? 'Following' : 'Follow'} icon={following ? 'checkmark' : 'person-add-outline'} variant={following ? 'outline' : 'soft'} size="sm" full={false} onPress={toggleFollow} />
                  <Button title="Challenge" icon="flash" size="sm" full={false} onPress={() => setChallenge(true)} />
                </View>
              )}
            </ProfileHeader>
            <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
              <Card style={{ flexDirection: 'row', paddingVertical: 18 }}>
                <Stat label="Wins" value={u.wins ?? 0} />
                <Stat label="Losses" value={u.losses ?? 0} />
                <Stat label="Win rate" value={u.winRate ?? 0} suffix="%" />
                <PressableScale onPress={() => nav.push('Followers', { userId: u.id, initialTab: 'followers' })} haptic={false} style={{ flex: 1 }}>
                  <Stat label="Followers" value={u.followerCount ?? 0} />
                </PressableScale>
              </Card>
              {!!u.badges?.length && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                  {u.badges.map((b) => (
                    <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.goldLight, paddingHorizontal: 10, height: 30, borderRadius: 15 }}>
                      <Ionicons name={(b.iconUrl as any) || 'ribbon'} size={14} color={colors.textGold} />
                      <Text style={{ color: colors.textGold, fontSize: 12, fontWeight: '700' }}>{b.name}</Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={[Type.heading, { color: colors.textPrimary, marginTop: 24, marginBottom: 12 }]}>Posts</Text>
            </View>
          </View>
        ) : undefined}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 20 }}>
            <PostCard
              post={item}
              mine={isMe}
              onPress={() => nav.push('PostDetail', { postId: item.id })}
            />
          </View>
        )}
        ListEmptyComponent={
          loading ? <View style={{ paddingTop: 80 }}><ListSkeleton rows={3} /></View>
          : error ? <View style={{ paddingTop: 100 }}><EmptyState icon="person-remove-outline" title="Player unavailable" subtitle={error} action="Go back" onAction={() => nav.pop()} /></View>
          : <EmptyState icon="images-outline" title="No posts yet" />
        }
      />
      <View style={{ position: 'absolute', top: insets.top + 10, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        {!isMe && <IconButton icon="ellipsis-horizontal" onPress={menu} />}
      </View>

      {u && <ChallengeSheet visible={challenge} onClose={() => setChallenge(false)} opponent={{ id: u.id, username: u.username, photoUrl: u.photoUrl }} />}
      <Sheet visible={reportOpen} onClose={() => setReportOpen(false)} title="Report player" footer={<Button title="Send report" variant="danger" onPress={report} />}>
        <Field label="What happened?" value={reason} onChangeText={setReason} multiline placeholder="Cheating, abuse, fake screenshots…" maxLength={500} />
      </Sheet>
    </View>
  );
}