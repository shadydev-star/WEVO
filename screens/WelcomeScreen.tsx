import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Logo from '../components/Logo';
import Glow from '../components/Glow';
import { Button, IconButton } from '../components/ui';
import { Fonts, Type } from '../styles/tokens';
import { TERMS_TEXT, PRIVACY_TEXT } from './LegalScreen';

const native = Platform.OS !== 'web';
const MAX_W = 520;

const SLIDES = [
  { icon: 'flash', title: 'Challenge anyone', text: 'Call out players in PUBG Mobile, 8 Ball Pool, FIFA on PS5 and more. Join a server, hit Ready, and the matches come to you.' },
  { icon: 'chatbubbles', title: 'Agree the stake in chat', text: 'Negotiate the coin stake and match rules. Once both sides accept, the coins are locked safely in escrow.' },
  { icon: 'shield-checkmark', title: 'Proof, then payout', text: 'Send a result screenshot. A moderator confirms the winner and the coins land in the winner’s wallet.' },
] as const;

const C = { bg: '#05030D', text: '#FFFFFF', sub: '#A99FC6', brand: '#8B5CF6', soft: '#C4B5FD', border: '#2A1C47' };

export default function WelcomeScreen({ onCreate, onSignIn }: { onCreate: () => void; onSignIn: () => void }) {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollView>(null);
  const userTouched = useRef(false);
  // measure the real container width (window can be resized / device-emulated on web)
  const [pw, setPw] = useState(Math.min(Dimensions.get('window').width, MAX_W));
  const pwRef = useRef(pw);
  pwRef.current = pw;
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  // Orchestrated reveal: glow → mark → words → pager → actions
  const glow = useRef(new Animated.Value(0)).current;
  const mark = useRef(new Animated.Value(0)).current;
  const words = useRef(new Animated.Value(0)).current;
  const pager = useRef(new Animated.Value(0)).current;
  const actions = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 700, easing: ease, useNativeDriver: native }),
      Animated.timing(mark, { toValue: 1, duration: 650, easing: Easing.out(Easing.back(1.4)), useNativeDriver: native }),
      Animated.timing(words, { toValue: 1, duration: 450, easing: ease, useNativeDriver: native }),
      Animated.timing(pager, { toValue: 1, duration: 400, easing: ease, useNativeDriver: native }),
      Animated.timing(actions, { toValue: 1, duration: 400, easing: ease, useNativeDriver: native }),
    ]).start();
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(breathe, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // gentle auto-advance until the user swipes
  useEffect(() => {
    const iv = setInterval(() => {
      if (userTouched.current) return;
      setPage((p) => {
        const n = (p + 1) % SLIDES.length;
        scroller.current?.scrollTo({ x: n * pwRef.current, animated: true });
        return n;
      });
    }, 4200);
    return () => clearInterval(iv);
  }, []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / pwRef.current));
  const rise = (v: Animated.Value, d = 18) => ({ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [d, 0] }) }] });

  return (
    <View style={[s.root, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <LinearGradient colors={['#0C0620', '#05030D']} style={StyleSheet.absoluteFill} />

      <View style={s.hero}>
        <Animated.View style={[s.glow, {
          opacity: glow,
          transform: [{ scale: Animated.add(glow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }), breathe.interpolate({ inputRange: [0, 1], outputRange: [0, 0.08] })) }],
        }]}>
          <Glow size={460} opacity={0.55} />
        </Animated.View>
        <Animated.View style={{ opacity: mark, transform: [{ scale: mark.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }) }] }}>
          <Logo size={Math.min(pw * 0.62, 280)} />
        </Animated.View>
        <Animated.View style={[{ alignItems: 'center', marginTop: 26 }, rise(words)]}>
          <Text style={s.brand}>WEVO</Text>
          <Text style={s.tag}>Back your skill.</Text>
        </Animated.View>
      </View>

      <Animated.View onLayout={(e) => setPw(Math.min(e.nativeEvent.layout.width, MAX_W))} style={[{ height: 176, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }, rise(pager, 12)]}>
        <ScrollView
          ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onScroll={onScroll} scrollEventThrottle={16} onTouchStart={() => { userTouched.current = true; }}
          style={{ width: pw }}
        >
          {SLIDES.map((sl) => (
            <View key={sl.title} style={{ width: pw, paddingHorizontal: 32, alignItems: 'center' }}>
              <View style={s.slideIcon}><Ionicons name={sl.icon as any} size={20} color={C.soft} /></View>
              <Text style={s.slideTitle}>{sl.title}</Text>
              <Text style={s.slideText}>{sl.text}</Text>
            </View>
          ))}
        </ScrollView>
        <View style={s.dots}>
          {SLIDES.map((_, i) => <View key={i} style={[s.dot, i === page && s.dotOn]} />)}
        </View>
      </Animated.View>

      <Animated.View style={[{ paddingHorizontal: 24, gap: 12, width: '100%', maxWidth: 520, alignSelf: 'center' }, rise(actions, 22)]}>
        <Button title="Create account" onPress={onCreate} icon="arrow-forward" />
        <Button title="I already have an account" onPress={onSignIn} variant="outline" />
        <Text style={s.legal}>18+ only · Stake responsibly · Moderated matches</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
          <Text style={s.legalLink} onPress={() => setLegal('terms')}>Terms of Service</Text>
          <Text style={s.legalLink} onPress={() => setLegal('privacy')}>Privacy Policy</Text>
        </View>
      </Animated.View>

      {/* Pre-login legal modal */}
      <Modal visible={!!legal} animationType="slide" onRequestClose={() => setLegal(null)}>
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconButton icon="chevron-back" onPress={() => setLegal(null)} />
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 20 }}>
              {legal === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
            </Text>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
            <Text style={{ color: C.sub, fontSize: 14, lineHeight: 22 }}>
              {legal === 'terms' ? TERMS_TEXT : PRIVACY_TEXT}
            </Text>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, justifyContent: 'space-between' },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 260 },
  glow: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  brand: { color: C.text, fontFamily: Fonts.display, fontSize: 40, letterSpacing: 10, paddingLeft: 10 },
  tag: { color: C.soft, ...Type.body, marginTop: 4, letterSpacing: 1.5 },
  slideIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#8B5CF626', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  slideTitle: { color: C.text, fontFamily: Fonts.displaySemi, fontSize: 19, marginBottom: 6, textAlign: 'center' },
  slideText: { color: C.sub, ...Type.body, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', position: 'absolute', bottom: 0, left: 0, right: 0 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.border },
  dotOn: { width: 20, backgroundColor: C.brand },
  legal: { color: '#6E6488', fontSize: 12, textAlign: 'center', marginTop: 2 },
  legalLink: { color: C.soft, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
});