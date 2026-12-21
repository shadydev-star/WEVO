import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRealtime } from '../context/RealtimeContext';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Text, TextInput, View, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavContext';
import { api, filePart, resolveUrl } from '../services/api';
import { getSocket, joinRoom } from '../services/socket';
import { choosePhoto } from '../services/media';
import { Avatar, Button, Chip, Coins, Field, IconButton, Pill, PressableScale, Segmented, Sheet, notifyHaptic, timeAgo } from '../components/ui';
import { statusMeta } from '../components/GameRow';
import { useToast } from '../components/Toast';
import { gameLabel } from '../constants/config';
import { Fonts } from '../styles/tokens';
import type { Game, Message } from '../types';

const OFFER_QUICK = [100, 500, 1000, 2000, 5000];
const PAGE_SIZE_GAME = 100;
const PAGE_SIZE_SERVER = 50;

export default function ChatRoomScreen({ gameId, serverId, title }: { gameId?: string; serverId?: string; title?: string }) {
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();
  const { setCurrentRoom, clearCurrentRoom } = useRealtime();
  const nav = useNav();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const me = user!.id;
  const isStaff = user?.role === 'MODERATOR' || user?.role === 'ADMIN';

  const [game, setGame] = useState<Game | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offer, setOffer] = useState('500');
  const [resultOpen, setResultOpen] = useState(false);
  const [claim, setClaim] = useState<'WIN' | 'LOSS'>('WIN');
  const [shot, setShot] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmit = useRef(0);

  const isGame = !!gameId;
  const roomId = (gameId || serverId)!;
  const roomKey = gameId ? { gameId } : { serverId };
  const pageSize = isGame ? PAGE_SIZE_GAME : PAGE_SIZE_SERVER;

  // Mark this conversation as read while viewing it
  useEffect(() => {
    const kind = isGame ? 'game' : 'server';
    setCurrentRoom(kind, roomId);
    return () => clearCurrentRoom();
  }, [roomId, isGame, setCurrentRoom, clearCurrentRoom]);

  // ── load (page 1) ──────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    try {
      if (isGame) {
        const [g, m] = await Promise.all([
          api.get(`/api/game/${gameId}`),
          api.get(`/api/chat/game/${gameId}?page=1&limit=${pageSize}`),
        ]);
        setGame(g.data.game);
        setMessages(m.data.messages);
        setHasMore(m.data.messages.length < m.data.pagination.total);
      } else {
        const m = await api.get(`/api/chat/server/${serverId}?page=1&limit=${pageSize}`);
        setMessages(m.data.messages);
        setHasMore(m.data.messages.length < m.data.pagination.total);
      }
      setPage(1);
      setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, [gameId, serverId, isGame, pageSize]);

  useEffect(() => { load(); }, [load]);

  // ── older pages (scroll-up in inverted list) ───────────────────────────────
  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    const nextPage = page + 1;
    try {
      const m = isGame
        ? await api.get(`/api/chat/game/${gameId}?page=${nextPage}&limit=${pageSize}`)
        : await api.get(`/api/chat/server/${serverId}?page=${nextPage}&limit=${pageSize}`);
      const older = m.data.messages as Message[];
      setMessages((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const fresh = older.filter((x) => !seen.has(x.id));
        return [...fresh, ...prev];
      });
      setPage(nextPage);
      const p = m.data.pagination;
      setHasMore(older.length > 0 && p.page * p.limit < p.total);
    } catch (e: any) {
      toast.show(e.message, 'error');
    } finally { setLoadingOlder(false); }
  }, [loadingOlder, hasMore, page, isGame, gameId, serverId, pageSize, toast]);

  // ── realtime ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const leave = joinRoom(isGame ? 'game' : 'server', roomId);
    const s = getSocket();
    const onMsg = (m: Message) => {
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      if (m.sender.id !== me) setTyping(null);
    };
    const onDel = ({ id }: { id: string }) => setMessages((prev) => prev.filter((x) => x.id !== id));
    const onGame = (g: Game) => { if (g.id === gameId) setGame(g); };
    const onTypingStart = ({ userId, username }: any) => { if (userId !== me) setTyping(username); };
    const onTypingStop = ({ userId }: any) => { if (!userId || userId !== me) setTyping(null); };
    s?.on('message:new', onMsg);
    s?.on('message:deleted', onDel);
    s?.on('game:update', onGame);
    s?.on('typing:start', onTypingStart);
    s?.on('typing:stop', onTypingStop);
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      s?.emit('typing:stop', roomKey);
      leave();
      s?.off('message:new', onMsg); s?.off('message:deleted', onDel); s?.off('game:update', onGame);
      s?.off('typing:start', onTypingStart); s?.off('typing:stop', onTypingStop);
    };
  }, [roomId, isGame, gameId, me]);

  // ── derived state ──────────────────────────────────────────────────────────
  const isP1 = game?.player1.id === me;
  const isP2 = game?.player2?.id === me;
  const isPlayer = isP1 || isP2;
  const other = game ? (isP1 ? game.player2 : game.player1) : null;
  const status = game?.status;
  const closed = status === 'COMPLETED' || status === 'CANCELLED';
  const canChat = isGame ? isPlayer && !closed : true;
  const latestOfferId = useMemo(() => [...messages].reverse().find((m) => m.messageType === 'COIN_OFFER')?.id, [messages]);
  const data = useMemo(() => [...messages].reverse(), [messages]);

  // ── actions ────────────────────────────────────────────────────────────────
  const run = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key);
    try { const r = await fn(); if (r?.data?.game) setGame(r.data.game); if (ok) toast.show(ok, 'success'); notifyHaptic('success'); refreshUser(); return true; }
    catch (e: any) { notifyHaptic('error'); toast.show(e.message, 'error'); return false; }
    finally { setBusy(null); }
  };

  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true); setText('');
    getSocket()?.emit('typing:stop', roomKey);
    try {
      const payload = gameId ? { gameId, content } : { serverId, content };
      const r = await api.post('/api/chat/send', payload);
      setMessages((prev) => (prev.some((x) => x.id === r.data.message.id) ? prev : [...prev, r.data.message]));
    } catch (e: any) { setText(content); toast.show(e.message, 'error'); } finally { setSending(false); }
  };

  const onType = (t: string) => {
    setText(t);
    const now = Date.now();
    if (now - lastTypingEmit.current > 2000) {
      getSocket()?.emit('typing:start', roomKey);
      lastTypingEmit.current = now;
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => getSocket()?.emit('typing:stop', roomKey), 2500);
  };

  const attach = async () => {
    const uri = await choosePhoto();
    if (!uri) return;
    setSending(true);
    try {
      const form = new FormData();
      if (gameId) form.append('gameId', gameId); else form.append('serverId', serverId!);
      form.append('messageType', 'SCREENSHOT');
      form.append('screenshot', filePart(uri, 'photo.jpg', 'image/jpeg'), 'photo.jpg');
      const r = await api.upload('POST', '/api/chat/send', form);
      setMessages((prev) => (prev.some((x) => x.id === r.data.message.id) ? prev : [...prev, r.data.message]));
    } catch (e: any) { toast.show(e.message, 'error'); } finally { setSending(false); }
  };

  const accept = () => run('accept', () => api.post(`/api/game/${gameId}/accept`), 'Match started — good luck!');
  const decline = () => run('decline', () => api.post(`/api/game/${gameId}/decline`));
  const cancel = () => Alert.alert('Cancel match?', game?.status === 'IN_PROGRESS' ? 'Both stakes will be refunded.' : 'The challenge will be withdrawn.', [
    { text: 'Keep match', style: 'cancel' },
    { text: 'Cancel match', style: 'destructive', onPress: () => run('cancel', () => api.post(`/api/game/${gameId}/cancel`)) },
  ]);
  const dispute = () => Alert.alert('Dispute this result?', 'A moderator will review the chat and screenshot.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Dispute', style: 'destructive', onPress: () => run('dispute', () => api.post(`/api/game/${gameId}/dispute`, { reason: 'Result disputed by player' })) },
  ]);
  const sendOffer = async () => {
    const amount = parseInt(offer || '0', 10);
    if (!Number.isFinite(amount) || amount < 0) return toast.show('Enter a valid amount.', 'error');
    if (await run('offer', () => api.post(`/api/game/${gameId}/offer`, { amount }))) setOfferOpen(false);
  };
  const respond = (acceptIt: boolean) => run('respond', () => api.post(`/api/game/${gameId}/offer/respond`, { accept: acceptIt }), acceptIt ? 'Stake agreed' : undefined);
  const submitResult = async () => {
    if (!shot) return toast.show('Attach a screenshot of the final result.', 'error');
    const form = new FormData();
    form.append('gameId', gameId!);
    form.append('claim', claim);
    form.append('screenshot', filePart(shot, 'result.jpg', 'image/jpeg'), 'result.jpg');
    if (await run('submit', () => api.upload('POST', '/api/game/submit_screenshot', form), 'Submitted for moderator review')) { setResultOpen(false); setShot(null); }
  };

  // ── render pieces ──────────────────────────────────────────────────────────
  const renderMessage = ({ item: m }: { item: Message }) => {
    const mine = m.sender.id === me;
    if (m.messageType === 'SYSTEM') {
      return (
        <View style={{ alignItems: 'center', marginVertical: 8, paddingHorizontal: 24 }}>
          <Text style={{ color: colors.textTertiary, fontSize: 12, textAlign: 'center', lineHeight: 17 }}>{m.content}</Text>
        </View>
      );
    }
    if (m.messageType === 'COIN_OFFER') {
      let amount = m.metadata?.amount;
      if (amount == null) { try { amount = JSON.parse(m.content || '{}').amount; } catch {} }
      const live = m.id === latestOfferId && game?.pendingOffer?.amount != null && game.status === 'PENDING';
      const fromOther = !mine;
      return (
        <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginVertical: 6, maxWidth: '82%' }}>
          <View style={{ backgroundColor: colors.surfaceLight, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: live ? colors.gold : colors.border, minWidth: 210 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>{mine ? 'YOUR STAKE OFFER' : `${m.sender.username.toUpperCase()} OFFERS`}</Text>
            <Coins amount={amount ?? 0} size={22} style={{ marginVertical: 6 }} />
            <Text style={{ color: colors.textTertiary, fontSize: 12 }}>per player · winner takes {((amount ?? 0) * 2).toLocaleString()}</Text>
            {live && fromOther && isPlayer && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Button title="Accept" size="sm" onPress={() => respond(true)} loading={busy === 'respond'} style={{ flex: 1 }} />
                <Button title="Decline" size="sm" variant="outline" onPress={() => respond(false)} style={{ flex: 1 }} />
              </View>
            )}
            {live && mine && <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700', marginTop: 8 }}>Waiting for response…</Text>}
          </View>
          <Text style={{ color: colors.textTertiary, fontSize: 10, marginTop: 3, alignSelf: mine ? 'flex-end' : 'flex-start' }}>{timeAgo(m.createdAt)}</Text>
        </View>
      );
    }
    const isShot = m.messageType === 'SCREENSHOT' && !!m.screenshotUrl;
    return (
      <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginVertical: 3, maxWidth: '82%', flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        {!mine && <Avatar uri={m.sender.photoUrl} name={m.sender.username} size={28} />}
        <View>
          {!mine && !isGame && <Text style={{ color: colors.textGold, fontSize: 11, fontWeight: '800', marginBottom: 2, marginLeft: 4 }}>{m.sender.username}</Text>}
          {mine ? (
            <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} style={{ borderRadius: 20, borderBottomRightRadius: 6, padding: isShot ? 4 : 12, paddingHorizontal: isShot ? 4 : 14 }}>
              <Bubble m={m} fg={colors.onPrimary} onImage={setViewer} />
            </LinearGradient>
          ) : (
            <View style={{ backgroundColor: colors.surfaceLight, borderRadius: 20, borderBottomLeftRadius: 6, padding: isShot ? 4 : 12, paddingHorizontal: isShot ? 4 : 14 }}>
              <Bubble m={m} fg={colors.textPrimary} onImage={setViewer} />
            </View>
          )}
          <Text style={{ color: colors.textTertiary, fontSize: 10, marginTop: 3, alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: 4 }}>{timeAgo(m.createdAt)}</Text>
        </View>
      </View>
    );
  };

  const meta = status ? statusMeta(status) : null;
  const subtitle = isGame && game ? `${gameLabel(game.gameType)} · ${game.stakeAmount.toLocaleString()} coins each` : 'Server chat';

  const banner = (icon: keyof typeof Ionicons.glyphMap, tone: string, msg: string, children?: React.ReactNode) => (
    <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 16, backgroundColor: tone + '1F', borderWidth: 1, borderColor: tone + '55' }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Ionicons name={icon} size={20} color={tone} />
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 13, lineHeight: 18 }}>{msg}</Text>
      </View>
      {children}
    </View>
  );

  const actionPanel = () => {
    if (!isGame || !game) return null;
    if (!isPlayer) return isStaff ? banner('eye', colors.accentBlue, 'Moderator view — you can read this chat but not post.') : null;
    switch (status) {
      case 'PENDING':
        return banner('chatbubbles', colors.warning,
          isP2 ? `${other?.username} challenged you for ${game.stakeAmount.toLocaleString()} coins each. Agree the stake, then accept to lock the coins.` : 'Waiting for your opponent. Negotiate the stake here, then they accept to start.',
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {isP2 && <Button title={`Accept · ${game.stakeAmount.toLocaleString()}`} icon="checkmark" size="sm" full={false} loading={busy === 'accept'} onPress={accept} />}
            <Button title="Offer stake" icon="cash-outline" size="sm" variant="outline" full={false} onPress={() => { setOffer(String(game.stakeAmount || 500)); setOfferOpen(true); }} />
            {isP2 && <Button title="Decline" size="sm" variant="ghost" full={false} onPress={decline} />}
            {isP1 && <Button title="Cancel" size="sm" variant="ghost" full={false} onPress={cancel} />}
          </View>);
      case 'IN_PROGRESS':
        return banner('game-controller', colors.success, `Match live. ${(game.stakeAmount * 2).toLocaleString()} coins are locked in escrow. When you finish, submit a screenshot of the result.`,
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title="Submit result" icon="camera" size="sm" full={false} onPress={() => setResultOpen(true)} />
            {isP1 && <Button title="Cancel & refund" size="sm" variant="ghost" full={false} onPress={cancel} />}
          </View>);
      case 'AWAITING_VERIFICATION': {
        const bySomeoneElse = game.submittedBy && game.submittedBy.id !== me;
        return banner('shield-checkmark', colors.gold, `${game.submittedBy?.username || 'A player'} submitted a result${game.claimedWinner ? ` (claims ${game.claimedWinner.username} won)` : ''}. A moderator is verifying it.`,
          bySomeoneElse ? <View style={{ marginTop: 12 }}><Button title="Dispute result" icon="flag" size="sm" variant="danger" full={false} onPress={dispute} loading={busy === 'dispute'} /></View> : null);
      }
      case 'DISPUTED': return banner('alert-circle', colors.error, 'This result is disputed. A moderator is reviewing the chat and screenshot.');
      case 'COMPLETED': return banner('trophy', colors.success, game.winner ? `${game.winner.id === me ? 'You won! 🏆' : `${game.winner.username} won.`} The moderator has settled this match.` : 'Match ended without a winner. Stakes were refunded.');
      case 'CANCELLED': return banner('close-circle', colors.textTertiary, 'This match was cancelled.');
    }
    return null;
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: colors.background }}>
      {/* header */}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <IconButton icon="chevron-back" onPress={() => nav.pop()} />
        {isGame && other ? (
          <PressableScale onPress={() => nav.push('UserProfile', { userId: other.id })} haptic={false}><Avatar uri={other.photoUrl} name={other.username} size={40} /></PressableScale>
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="people" size={20} color={colors.gold} /></View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textPrimary, fontFamily: Fonts.displaySemi, fontSize: 17 }} numberOfLines={1}>{(isGame && other?.username) || title || 'Chat'}</Text>
          <Text style={{ color: typing ? colors.success : colors.textSecondary, fontSize: 12 }} numberOfLines={1}>{typing ? `${typing} is typing…` : subtitle}</Text>
        </View>
        {meta && <Pill label={meta.label} tone={meta.tone} />}
      </View>

      {/* action banner (outside the inverted list so it sits under the header) */}
      {!loading && !error && actionPanel() && (
        <View style={{ paddingTop: 8 }}>{actionPanel()}</View>
      )}

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.gold} /></View>
      ) : error ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Text style={{ color: colors.textSecondary, textAlign: 'center', marginBottom: 16 }}>{error}</Text>
          <Button title="Retry" size="sm" full={false} onPress={() => { setLoading(true); load(); }} />
        </View>
      ) : (
        <FlatList
          inverted
          data={data}
          keyExtractor={(m) => m.id}
          renderItem={renderMessage}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingOlder ? <ActivityIndicator color={colors.gold} style={{ marginVertical: 12 }} /> : null}
          contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 12 }}
          ListEmptyComponent={<View style={{ transform: [{ scaleY: -1 }], padding: 40, alignItems: 'center' }}><Text style={{ color: colors.textTertiary }}>No messages yet — say hello 👋</Text></View>}
        />
      )}

      {/* composer */}
      {canChat ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
          <IconButton icon="camera-outline" onPress={attach} />
          <View style={{ flex: 1, backgroundColor: colors.surfaceLight, borderRadius: 22, paddingHorizontal: 16, minHeight: 40, maxHeight: 120, justifyContent: 'center' }}>
            <TextInput value={text} onChangeText={onType} placeholder="Message…" placeholderTextColor={colors.textTertiary} multiline
              style={{ color: colors.textPrimary, fontSize: 15, paddingVertical: Platform.OS === 'ios' ? 10 : 6, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) }} />
          </View>
          <PressableScale onPress={send} disabled={!text.trim() || sending} haptic={false}>
            <LinearGradient colors={[colors.gradientStart, colors.gradientEnd]} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
              {sending ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="arrow-up" size={20} color={colors.onPrimary} />}
            </LinearGradient>
          </PressableScale>
        </View>
      ) : (
        <View style={{ paddingVertical: 14, paddingBottom: Math.max(insets.bottom, 14), alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.textTertiary, fontSize: 13 }}>{closed ? 'This chat is closed.' : 'Read-only'}</Text>
        </View>
      )}

      {/* offer sheet */}
      <Sheet visible={offerOpen} onClose={() => setOfferOpen(false)} title="Offer a stake"
        footer={<Button title="Send offer" icon="send" onPress={sendOffer} loading={busy === 'offer'} />}>
        <Text style={{ color: colors.textSecondary, marginBottom: 12, lineHeight: 20 }}>Each player puts in this amount. The winner takes the full pot after the moderator confirms.</Text>
        <Field value={offer} onChangeText={(t) => setOffer(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {OFFER_QUICK.map((v) => <Chip key={v} label={v.toLocaleString()} active={parseInt(offer || '0', 10) === v} onPress={() => setOffer(String(v))} />)}
        </View>
      </Sheet>

      {/* result sheet */}
      <Sheet visible={resultOpen} onClose={() => setResultOpen(false)} title="Submit result"
        footer={<Button title="Send to moderators" icon="shield-checkmark" onPress={submitResult} loading={busy === 'submit'} disabled={!shot} />}>
        <Text style={{ color: colors.textSecondary, marginBottom: 14, lineHeight: 20 }}>Be honest — moderators review the chat and screenshot, and fake results can get your account suspended.</Text>
        <Segmented value={claim} onChange={setClaim} options={[{ id: 'WIN', label: 'I won' }, { id: 'LOSS', label: 'I lost' }]} />
        <View style={{ height: 16 }} />
        {shot ? (
          <View>
            <Image source={{ uri: shot }} style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: 16, backgroundColor: colors.surfaceLight }} resizeMode="cover" />
            <View style={{ position: 'absolute', top: 8, right: 8 }}><IconButton icon="close" size={32} onPress={() => setShot(null)} /></View>
          </View>
        ) : (
          <Button title="Attach result screenshot" icon="image-outline" variant="soft" onPress={async () => { const u = await choosePhoto(); if (u) setShot(u); }} />
        )}
      </Sheet>

      {/* full-screen image viewer */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable onPress={() => setViewer(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center' }}>
          {viewer && <Image source={{ uri: resolveUrl(viewer) }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
          <View style={{ position: 'absolute', top: insets.top + 12, right: 16 }}><IconButton icon="close" onPress={() => setViewer(null)} /></View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, fg, onImage }: { m: Message; fg: string; onImage: (u: string) => void }) {
  if (m.messageType === 'SCREENSHOT' && m.screenshotUrl) {
    return (
      <View>
        <Pressable onPress={() => onImage(m.screenshotUrl!)}>
          <Image source={{ uri: resolveUrl(m.screenshotUrl) }} style={{ width: 220, height: 160, borderRadius: 16 }} resizeMode="cover" />
        </Pressable>
        {!!m.content && <Text style={{ color: fg, fontSize: 13, padding: 8 }}>{m.content}</Text>}
      </View>
    );
  }
  return <Text style={{ color: fg, fontSize: 15, lineHeight: 21 }}>{m.content}</Text>;
}