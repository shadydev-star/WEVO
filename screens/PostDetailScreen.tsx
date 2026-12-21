import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api } from '../services/api';
import { Avatar, Button, EmptyState, IconButton, PressableScale, timeAgo } from '../components/ui';
import PostCard from '../components/PostCard';
import { useToast } from '../components/Toast';
import type { Post } from '../types';

export default function PostDetailScreen({ postId, focusComments }: { postId?: string; focusComments?: boolean }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const load = useCallback(async (silent = false) => {
    if (!postId) { setError('Missing post.'); setLoading(false); return; }
    silent ? setRefreshing(true) : setLoading(true);
    try {
      const r = await api.get(`/api/profile/posts/${postId}`);
      setPost(r.data.post);
      setError(null);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, [postId]);

  useEffect(() => { load(); }, [load]);

  // Auto-focus the comment input when arriving from a COMMENT notification.
  useEffect(() => {
    if (focusComments && post) {
      const t = setTimeout(() => inputRef.current?.focus(), 300);
      return () => clearTimeout(t);
    }
  }, [focusComments, post]);

  const sendComment = async () => {
    const content = comment.trim();
    if (!content || sending || !post) return;
    setSending(true);
    try {
      const r = await api.post(`/api/profile/posts/${post.id}/comment`, { content });
      setPost((p) => p ? { ...p, comments: [...(p.comments || []), r.data.comment] } : p);
      setComment('');
    } catch (e: any) { toast.show(e.message, 'error'); }
    finally { setSending(false); }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (error || !post) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, marginBottom: 12 }}>
          <IconButton icon="chevron-back" onPress={() => nav.pop()} />
          <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 17 }}>Post</Text>
        </View>
        <EmptyState icon="cloud-offline-outline" title="Couldn’t load post" subtitle={error || undefined} action="Retry" onAction={() => load()} />
      </View>
    );
  }

  const comments = post.comments || [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 17, flex: 1 }}>Post</Text>
      </View>

      <FlatList
        data={comments}
        keyExtractor={(c) => c.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.gold} />}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={
          <View style={{ paddingTop: 12 }}>
            <PostCard
              post={post}
              mine={post.user?.id === user?.id}
              onDeleted={() => nav.pop()}
              hideCommentsSheet
            />
            <Text style={{ color: colors.textSecondary, fontWeight: '800', fontSize: 13, paddingHorizontal: 20, marginTop: 8, marginBottom: 4 }}>
              Comments ({comments.length})
            </Text>
          </View>
        }
        renderItem={({ item: c }) => (
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 8 }}>
            <Avatar uri={c.user?.photoUrl} name={c.user?.username || '?'} size={32} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 13 }}>{c.user?.username || 'User'}</Text>
                <Text style={{ color: colors.textTertiary, fontSize: 11 }}>{timeAgo(c.createdAt)}</Text>
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2, lineHeight: 20 }}>{c.content}</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <Text style={{ color: colors.textTertiary, textAlign: 'center', paddingVertical: 24 }}>No comments yet — be the first.</Text>
        }
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
        <TextInput
          ref={inputRef}
          value={comment}
          onChangeText={setComment}
          placeholder="Write a comment…"
          placeholderTextColor={colors.textTertiary}
          style={{ flex: 1, backgroundColor: colors.surfaceLight, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, color: colors.textPrimary, fontSize: 15 }}
          multiline
        />
        <Button title="Send" size="sm" full={false} onPress={sendComment} loading={sending} disabled={!comment.trim()} />
      </View>
    </View>
  );
}