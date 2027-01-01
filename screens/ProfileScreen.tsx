import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api, filePart, resolveUrl } from '../services/api';
import { choosePhoto } from '../services/media';
import { Button, Card, CountUp, EmptyState, Field, IconButton, ListSkeleton, Pill, PressableScale, Segmented, Sheet, FadeIn, timeAgo, Coins } from '../components/ui';
import ProfileHeader, { Stat } from '../components/ProfileHeader';
import PostCard from '../components/PostCard';
import GameRow from '../components/GameRow';
import EditProfileSheet from '../components/EditProfileSheet';
import AdvertiseSheet from '../components/AdvertiseSheet';
import { useToast } from '../components/Toast';
import { gameLabel } from '../constants/config';
import { Fonts, Type } from '../styles/tokens';
import type { Ad, Game, Post, User } from '../types';

type TabId = 'posts' | 'matches' | 'ads';

export default function ProfileScreen() {
  const { colors } = useTheme();
  const { user: authUser, patchUser } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();

  const [me, setMe] = useState<User | null>(null);
  const [tab, setTab] = useState<TabId>('posts');
  const [posts, setPosts] = useState<Post[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [adOpen, setAdOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!authUser) return;
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const [p, po, gh, ad] = await Promise.all([
        api.get('/api/profile/me'),
        api.get(`/api/profile/${authUser.id}/posts`),
        api.get('/api/game/history', { limit: 30 }),
        api.get('/api/ads/mine'),
      ]);
      setMe(p.data.user);
      patchUser({ coinBalance: p.data.user.coinBalance, badges: p.data.user.badges, photoUrl: p.data.user.photoUrl, bio: p.data.user.bio });
      setPosts(po.data.posts);
      setGames(gh.data.games);
      setAds(ad.data.ads);
      setError(null);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, [authUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const data: any[] = tab === 'posts' ? posts : tab === 'matches' ? games : ads;

  const header = me && (
    <View>
      <ProfileHeader user={me} topInset={insets.top}>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Button title="Edit profile" icon="create-outline" variant="outline" size="sm" full={false} onPress={() => setEditOpen(true)} />
          <Button title="New post" icon="add" size="sm" full={false} onPress={() => setComposeOpen(true)} />
        </View>
      </ProfileHeader>

      <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
        <FadeIn>
          <PressableScale onPress={() => nav.push('Wallet')}>
            <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={{ borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'center', shadowColor: colors.gold, shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>COIN BALANCE</Text>
                <CountUp value={me.coinBalance ?? 0} style={{ color: '#fff', fontFamily: Fonts.display, fontSize: 32, marginTop: 4 }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, height: 36, borderRadius: 18 }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Wallet</Text>
                <Ionicons name="chevron-forward" size={14} color="#fff" />
              </View>
            </LinearGradient>
          </PressableScale>
        </FadeIn>

       <FadeIn delay={80}>
          <Card style={{ flexDirection: 'row', marginTop: 14, paddingVertical: 18 }}>
            <Stat label="Wins" value={me.wins ?? 0} />
            <Stat label="Losses" value={me.losses ?? 0} />
            <Stat label="Win rate" value={me.winRate ?? 0} suffix="%" />
            <PressableScale onPress={() => nav.push('Followers', { userId: me.id, initialTab: 'followers' })} haptic={false} style={{ flex: 1 }}>
              <Stat label="Followers" value={me.followerCount ?? 0} />
            </PressableScale>
          </Card>
        </FadeIn>

        {!!me.badges?.length && (
          <FadeIn delay={140}>
            <Text style={[Type.heading, { color: colors.textPrimary, marginTop: 20, marginBottom: 10 }]}>Achievements</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {me.badges.map((b) => (
                <View key={b.id} style={{ alignItems: 'center', width: 76 }}>
                  <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.gold }}>
                    <Ionicons name={(b.iconUrl as any) || 'ribbon'} size={24} color={colors.textGold} />
                  </View>
                  <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 11, textAlign: 'center', marginTop: 5, fontWeight: '600' }}>{b.name}</Text>
                </View>
              ))}
            </View>
          </FadeIn>
        )}

        <View style={{ marginTop: 22, marginBottom: 14 }}>
          <Segmented<TabId> value={tab} onChange={setTab} options={[{ id: 'posts', label: 'Posts' }, { id: 'matches', label: 'Matches' }, { id: 'ads', label: 'Advertise' }]} />
        </View>
        {tab === 'ads' && (
          <Button title="Advertise a game with coins" icon="megaphone-outline" onPress={() => setAdOpen(true)} style={{ marginBottom: 14 }} />
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={loading ? [] : data}
        keyExtractor={(i: any) => i.id}
        ListHeaderComponent={header || undefined}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 20 }}>
            {tab === 'posts' ? (
              <PostCard
                post={item}
                mine
                onPress={() => nav.push('PostDetail', { postId: item.id })}
                onDeleted={(id) => setPosts((p) => p.filter((x) => x.id !== id))}
              />
            )
              : tab === 'matches' ? <GameRow game={item} meId={authUser!.id} />
              : <AdRow ad={item} />}
          </View>
        )}
        ListEmptyComponent={
          loading ? <View style={{ paddingTop: 40 }}><ListSkeleton rows={4} /></View> :
          error ? <EmptyState icon="cloud-offline-outline" title="Couldn’t load your profile" subtitle={error} action="Retry" onAction={() => load()} /> :
          tab === 'posts' ? <EmptyState icon="images-outline" title="No posts yet" subtitle="Share a win, a highlight or what you’re playing." action="Write a post" onAction={() => setComposeOpen(true)} /> :
          tab === 'matches' ? <EmptyState icon="game-controller-outline" title="No matches yet" subtitle="Join a server and send your first challenge." action="Find players" onAction={() => nav.setTab('Servers')} /> :
          <EmptyState icon="megaphone-outline" title="No ads yet" subtitle="Promote a game to get challengers fast." />
        }
      />
      <EditProfileSheet visible={editOpen} onClose={() => setEditOpen(false)} onSaved={() => load(true)} />
      <AdvertiseSheet visible={adOpen} onClose={() => setAdOpen(false)} onCreated={() => load(true)} />
      <ComposeSheet visible={composeOpen} onClose={() => setComposeOpen(false)} onPosted={(p) => { setPosts((x) => [p, ...x]); setTab('posts'); }} />
    </View>
  );
}

function AdRow({ ad }: { ad: Ad }) {
  const { colors } = useTheme();
  const live = new Date(ad.expiresAt) > new Date();
  return (
    <Card style={{ marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800', flex: 1, fontSize: 15 }} numberOfLines={1}>{ad.title}</Text>
        <Pill label={live ? 'LIVE' : 'ENDED'} tone={live ? 'success' : 'muted'} />
      </View>
      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>{gameLabel(ad.gameType)}{ad.sponsored ? ' · Sponsored' : ''}</Text>
      <View style={{ flexDirection: 'row', gap: 18, marginTop: 10 }}>
        <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{ad.impressions} views</Text>
        <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{ad.clicks} taps</Text>
        <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{ad.cost.toLocaleString()} coins</Text>
      </View>
    </Card>
  );
}

function ComposeSheet({ visible, onClose, onPosted }: { visible: boolean; onClose: () => void; onPosted: (p: Post) => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setText(''); setImage(null); } }, [visible]);

  const post = async () => {
    if (!text.trim() && !image) return toast.show('Write something or add a photo.', 'error');
    setBusy(true);
    try {
      const form = new FormData();
      form.append('content', text.trim());
      if (image) form.append('image', filePart(image, 'post.jpg', 'image/jpeg'), 'post.jpg');
      const res = await api.upload('POST', '/api/profile/posts', form);
      onPosted(res.data.post);
      onClose();
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="New post" footer={<Button title="Post" onPress={post} loading={busy} />}>
      <Field value={text} onChangeText={setText} multiline placeholder="What’s happening on the leaderboard?" maxLength={1000} />
      {image ? (
        <View style={{ marginBottom: 12 }}>
          <Image source={{ uri: image }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 16 }} />
          <View style={{ position: 'absolute', top: 8, right: 8 }}><IconButton icon="close" size={32} onPress={() => setImage(null)} /></View>
        </View>
      ) : (
        <Button title="Add a photo" icon="image-outline" variant="soft" size="sm" full={false} onPress={async () => { const u = await choosePhoto(); if (u) setImage(u); }} />
      )}
    </Sheet>
  );
}