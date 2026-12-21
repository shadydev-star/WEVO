import React, { useEffect, useState } from 'react';
import { Alert, Image, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavContext';
import { api, resolveUrl } from '../services/api';
import { Avatar, Button, Card, Coins, Field, PressableScale, Sheet, Pill, timeAgo, thud } from './ui';
import { useToast } from './Toast';
import { gameLabel } from '../constants/config';
import type { Comment, Post } from '../types';

export default function PostCard({
  post,
  mine,
  onDeleted,
  onPress,
  hideCommentsSheet,
}: {
  post: Post;
  mine?: boolean;
  onDeleted?: (id: string) => void;
  /** When provided, tapping the card body opens it (e.g. PostDetail). */
  onPress?: () => void;
  /** On the detail screen, comments are rendered inline — don't open the sheet. */
  hideCommentsSheet?: boolean;
}) {
  const { colors } = useTheme();
  const nav = useNav();
  const toast = useToast();
  const [p, setP] = useState(post);
  const [open, setOpen] = useState(false);
  useEffect(() => setP(post), [post]);

  const like = async () => {
    thud();
    const next = { ...p, likedByMe: !p.likedByMe, likeCount: p.likeCount + (p.likedByMe ? -1 : 1) };
    setP(next); // optimistic
    try {
      const res = await api.post(`/api/profile/posts/${p.id}/like`);
      setP((c) => ({ ...c, likedByMe: res.data.liked, likeCount: res.data.likeCount }));
    } catch { setP(p); }
  };

  const share = async () => {
    try {
      const msg = `${p.user.username} on WEVO: ${p.content || 'Check out this post'}`;
      const r = await Share.share({ message: msg });
      if (r.action === Share.sharedAction) {
        const res = await api.post(`/api/profile/posts/${p.id}/share`);
        setP((c) => ({ ...c, shareCount: res.data.shareCount }));
      }
    } catch {}
  };

  const remove = () =>
    Alert.alert('Delete post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await api.del(`/api/profile/posts/${p.id}`); onDeleted?.(p.id); } catch (e: any) { toast.show(e.message, 'error'); }
      } },
    ]);

  const act = (icon: keyof typeof Ionicons.glyphMap, label: number, onPress: () => void, on?: boolean) => (
    <PressableScale
      onPress={(e?: any) => { e?.stopPropagation?.(); onPress(); }}
      haptic={false}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingRight: 18 }}
    >
      <Ionicons name={icon} size={20} color={on ? colors.error : colors.textSecondary} />
      <Text style={{ color: on ? colors.error : colors.textSecondary, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </PressableScale>
  );

  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <PressableScale
          onPress={(e?: any) => { e?.stopPropagation?.(); if (!mine) nav.push('UserProfile', { userId: p.user.id }); }}
          haptic={false}
        >
          <Avatar uri={p.user.photoUrl} name={p.user.username} size={40} />
        </PressableScale>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 15 }}>{p.user.username}</Text>
            {p.user.isVerified && <Ionicons name="checkmark-circle" size={14} color={colors.gold} />}
          </View>
          <Text style={{ color: colors.textTertiary, fontSize: 12 }}>{timeAgo(p.createdAt)}</Text>
        </View>
        {mine && (
          <PressableScale onPress={(e?: any) => { e?.stopPropagation?.(); remove(); }} haptic={false}>
            <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
          </PressableScale>
        )}
      </View>

      {!!p.content && <Text style={{ color: colors.textPrimary, fontSize: 15, lineHeight: 22 }}>{p.content}</Text>}
      {!!p.game && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
          <Pill label={gameLabel(p.game.gameType)} icon="game-controller" />
          {p.game.stakeAmount > 0 && <Coins amount={p.game.stakeAmount} size={13} color={colors.textGold} />}
        </View>
      )}
      {!!p.imageUrl && (
        <Image source={{ uri: resolveUrl(p.imageUrl) }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14, marginTop: 12, backgroundColor: colors.surfaceLight }} resizeMode="cover" />
      )}

      <View style={{ flexDirection: 'row', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
        {act(p.likedByMe ? 'heart' : 'heart-outline', p.likeCount, like, p.likedByMe)}
        {act('chatbubble-outline', p.commentCount, () => {
          if (hideCommentsSheet && onPress) onPress();
          else setOpen(true);
        })}
        {act('share-social-outline', p.shareCount, share)}
      </View>
    </>
  );

  return (
    <Card style={{ marginBottom: 12 }}>
      {onPress ? (
        <PressableScale onPress={onPress} haptic={false} scaleTo={0.99}>
          {body}
        </PressableScale>
      ) : body}

      {!hideCommentsSheet && (
        <CommentsSheet postId={p.id} visible={open} onClose={() => setOpen(false)} onCount={(n) => setP((c) => ({ ...c, commentCount: n }))} />
      )}
    </Card>
  );
}

function CommentsSheet({ postId, visible, onClose, onCount }: { postId: string; visible: boolean; onClose: () => void; onCount: (n: number) => void }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [items, setItems] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    api.get(`/api/profile/posts/${postId}/comments`).then((r) => setItems(r.data.comments)).catch(() => {}).finally(() => setLoading(false));
  }, [visible, postId]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api.post(`/api/profile/posts/${postId}/comment`, { content: text.trim() });
      setItems((c) => [...c, { ...r.data.comment, user: r.data.comment.user }]);
      onCount(r.data.commentCount);
      setText('');
      api.get(`/api/profile/posts/${postId}/comments`).then((x) => setItems(x.data.comments)).catch(() => {});
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Comments"
      footer={
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Field style={{ flex: 1, marginBottom: 0 }} value={text} onChangeText={setText} placeholder="Add a comment…" maxLength={500} />
          <Button title="Post" onPress={send} loading={busy} size="sm" full={false} style={{ marginTop: 8 }} />
        </View>
      }>
      {loading ? <Text style={{ color: colors.textTertiary }}>Loading…</Text> : items.length === 0 ? (
        <Text style={{ color: colors.textSecondary, textAlign: 'center', paddingVertical: 24 }}>No comments yet. Start the conversation.</Text>
      ) : items.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <Avatar uri={c.user?.photoUrl} name={c.user?.username} size={32} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 13 }}>{c.user?.username || 'player'} <Text style={{ color: colors.textTertiary, fontWeight: '500' }}>· {timeAgo(c.createdAt)}</Text></Text>
            <Text style={{ color: colors.textPrimary, fontSize: 14, marginTop: 2 }}>{c.content}</Text>
          </View>
        </View>
      ))}
    </Sheet>
  );
}