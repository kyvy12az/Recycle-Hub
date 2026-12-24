import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Linking, Platform,
  ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import axios, { isAxiosError } from 'axios';
import { ArrowUp, ChevronRight, MapPin, X } from 'lucide-react-native';
import { Colors } from '@/constants/colors';
import { brandGradient, mobileSpacing, mobileType } from '@/constants/auth-theme';
import BackButton from '@/components/BackButton';
import { useAuth } from '@/contexts/AuthContext';
import { RecycleAssistantIcon } from '@/components/RecycleAssistantIcon';

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://172.26.40.30:5000').replace(/\/$/, '');
const number = new Intl.NumberFormat('vi-VN');
const examples = [
  'Chai nhựa cần chuẩn bị thế nào trước khi giao?',
  'Tìm bài bán lon nhôm gần tôi',
];

type WasteItem = { wasteTypeName: string; quantity: number; pricePerKg: number };
type Listing = {
  listingId: string;
  district?: string;
  distanceKm?: number | null;
  imageUrl?: string | null;
  items: WasteItem[];
};
type ChatReply = {
  needs_location: boolean;
  message?: string;
  guide?: {
    answer: string;
    sources: { id: string; source_title: string; source_url: string; source_scope: string }[];
  };
  listing?: { status: 'success' | 'needs_location'; message?: string; listings?: Listing[] };
  listing_detail?: Listing;
};
type Turn = {
  id: number;
  user: { query?: string; district?: string; shared_location?: boolean };
  assistant?: ChatReply;
  error?: string;
};
type ChatRequest = { query: string } | { district: string } | { origin: { lat: number; lng: number } };

function errorMessage(error: unknown) {
  if (error instanceof AssistantInputError) return error.message;
  if (isAxiosError(error)) {
    if (error.response?.status === 401) return 'Phiên đăng nhập cần được xác thực lại. Vui lòng đăng nhập lại.';
    const detail = error.response?.data?.detail;
    if (typeof detail === 'string') return detail;
  }
  return 'Không thể kết nối với trợ lý. Vui lòng thử lại.';
}

export default function RecycleAssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { getAuthToken } = useAuth();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const screen = useRef<ComponentRef<typeof View>>(null);
  const requestInProgress = useRef(false);
  const nextTurnId = useRef(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [enterDistrict, setEnterDistrict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsLocation, setNeedsLocation] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
      list.current?.scrollToEnd({ animated: true });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const token = await getAuthToken();
        if (!token || !active) return;
        const response = await axios.get<{ needs_location: boolean }>(
          `${API_URL}/api/recycle-chat/state`,
          {
            headers: { Authorization: `Bearer ${token}`, 'bypass-tunnel-reminder': 'true' },
            signal: controller.signal,
            timeout: 10000,
          },
        );
        if (active && !requestInProgress.current) setNeedsLocation(response.data.needs_location);
      } catch {
        // Sending a message still works if fetching the initial memory state fails.
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [getAuthToken]);

  async function authConfig() {
    const token = await getAuthToken();
    if (!token) throw new AssistantInputError('Vui lòng đăng nhập lại để sử dụng trợ lý.');
    return {
      headers: { Authorization: `Bearer ${token}`, 'bypass-tunnel-reminder': 'true' },
      timeout: 95000,
    };
  }

  async function submit(request: ChatRequest | (() => Promise<ChatRequest>)) {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    setBusy(true);
    setError('');
    let turnId: number | undefined;
    try {
      const payload = typeof request === 'function' ? await request() : request;
      const id = nextTurnId.current++;
      turnId = id;
      const user = 'origin' in payload ? { shared_location: true } : payload;
      setTurns(current => [...current, { id, user }]);
      setDraft('');
      setEnterDistrict(false);
      const response = await axios.post<ChatReply>(
        `${API_URL}/api/recycle-chat`,
        payload,
        await authConfig(),
      );
      const assistant = response.data;
      setNeedsLocation(assistant.needs_location);
      setTurns(current => current.map(turn => turn.id === id ? { ...turn, assistant } : turn));
    } catch (cause) {
      const message = errorMessage(cause);
      if (turnId === undefined) setError(message);
      else setTurns(current => current.map(turn => turn.id === turnId ? { ...turn, error: message } : turn));
    } finally {
      requestInProgress.current = false;
      setBusy(false);
    }
  }

  function shareLocation() {
    void submit(async () => {
      if (Platform.OS === 'web' && !globalThis.isSecureContext) {
        throw new AssistantInputError('Hãy nhập khu vực để tìm bài đăng trên trình duyệt này.');
      }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        throw new AssistantInputError('Chưa có quyền vị trí. Bạn có thể nhập khu vực thay thế.');
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { origin: { lat: coords.latitude, lng: coords.longitude } };
    });
  }

  function openListing(id: string) {
    router.push({ pathname: '/buyer-detail', params: { id } });
  }

  function sendDraft() {
    const value = draft.trim();
    if (!value) return;
    void submit(enterDistrict ? { district: value } : { query: value });
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={brandGradient} style={{ paddingTop: insets.top }}>
        <View style={styles.header}>
          <BackButton size={28} onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/');
          }} />
          <Text accessibilityRole="header" style={styles.headerTitle}>Trợ lý tái chế</Text>
          <View style={styles.headerSpacer} />
        </View>
      </LinearGradient>
      <View
        ref={screen}
        style={styles.screen}
        onLayout={Platform.OS === 'ios' ? () => {
          screen.current?.measureInWindow((_x, y) => setKeyboardOffset(y));
        } : undefined}
      >
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.select({ ios: 'padding', android: 'height' })}
          keyboardVerticalOffset={keyboardOffset}
        >
          <SafeAreaView edges={keyboardVisible ? [] : ['bottom']} style={styles.screen}>
            <ScrollView
              ref={list}
              style={styles.screen}
              contentContainerStyle={styles.messages}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => list.current?.scrollToEnd({ animated: turns.length > 0 })}
            >
              {turns.length === 0 && !needsLocation && (
                <View style={styles.intro}>
                  <View style={styles.introIcon}><RecycleAssistantIcon size={32} /></View>
                  <Text style={styles.introTitle}>Bạn muốn hỏi gì?</Text>
                  <Text style={styles.body}>Tra cách xử lý rác hoặc tìm bài bán vật liệu tái chế quanh bạn.</Text>
                  {examples.map(example => (
                    <TouchableOpacity key={example} accessibilityRole="button" disabled={busy} style={styles.example}
                      onPress={() => void submit({ query: example })}>
                      <Text style={styles.actionText}>{example}</Text>
                      <ChevronRight size={16} color={Colors.primary} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {turns.length === 0 && needsLocation && (
                <AssistantRow>
                  <Text style={[styles.body, styles.assistantBubble]}>
                    Chia sẻ vị trí hoặc nhập khu vực để tiếp tục lượt tìm trước.
                  </Text>
                </AssistantRow>
              )}
              {turns.map(turn => (
                <View key={turn.id} style={styles.turn}>
                  <View style={styles.userBubble}>
                    <Text style={[styles.body, styles.userBubbleText]}>{turn.user.query || turn.user.district || 'Dùng vị trí hiện tại'}</Text>
                  </View>
                  {turn.assistant ? (
                    <AssistantRow><AssistantReply reply={turn.assistant} openListing={openListing} /></AssistantRow>
                  ) : turn.error ? (
                    <Text style={styles.turnError} accessibilityLiveRegion="polite">{turn.error}</Text>
                  ) : (
                    <AssistantRow>
                      <View style={[styles.assistantBubble, styles.waiting]} accessibilityLiveRegion="polite">
                        <ActivityIndicator size="small" color={Colors.primary} />
                        <Text style={styles.secondary}>Đang trả lời…</Text>
                      </View>
                    </AssistantRow>
                  )}
                </View>
              ))}
              {busy && turns.every(turn => turn.assistant || turn.error) && (
                <View style={styles.waiting} accessibilityLiveRegion="polite">
                  <ActivityIndicator size="small" color={Colors.primary} />
                  <Text style={styles.secondary}>Đang xử lý…</Text>
                </View>
              )}
            </ScrollView>
            {needsLocation && !enterDistrict && (
              <View style={styles.locationActions}>
                <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.outlineButton} onPress={shareLocation}>
                  <MapPin size={16} color={Colors.primary} />
                  <Text style={styles.actionText}>Dùng vị trí hiện tại</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.outlineButton} onPress={() => {
                  setEnterDistrict(true);
                  setDraft('');
                  input.current?.focus();
                }}>
                  <Text style={styles.actionText}>Nhập khu vực</Text>
                </TouchableOpacity>
              </View>
            )}
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            <View style={styles.composer}>
              {enterDistrict && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Hủy nhập khu vực" style={styles.iconButton} onPress={() => {
                  setEnterDistrict(false);
                  setDraft('');
                }}>
                  <X size={20} color={Colors.primary} />
                </TouchableOpacity>
              )}
              <TextInput
                ref={input}
                accessibilityLabel={enterDistrict ? 'Khu vực tìm bài' : 'Câu hỏi'}
                value={draft}
                onChangeText={setDraft}
                placeholder={enterDistrict ? 'Ví dụ: Hải Châu' : 'Nhập câu hỏi…'}
                placeholderTextColor={Colors.textSecondary}
                maxLength={enterDistrict ? 120 : 1000}
                multiline={!enterDistrict}
                onSubmitEditing={enterDistrict ? sendDraft : undefined}
                style={styles.input}
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Gửi"
                disabled={busy || !draft.trim()}
                onPress={sendDraft}
                style={[styles.send, (busy || !draft.trim()) && styles.disabled]}
              >
                <ArrowUp size={21} color={Colors.white} />
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}

class AssistantInputError extends Error {}

function AssistantRow({ children }: { children: ReactNode }) {
  return (
    <View style={styles.assistantRow}>
      <View style={styles.assistantAvatar}><RecycleAssistantIcon size={22} /></View>
      <View style={styles.assistantContent}>{children}</View>
    </View>
  );
}

function AssistantReply({ reply, openListing }: {
  reply: ChatReply;
  openListing: (id: string) => void;
}) {
  const listings = reply.listing?.listings ?? [];
  return (
    <View style={styles.reply}>
      {reply.guide && (
        <View style={styles.assistantBubble}>
          <Text style={styles.body}>{reply.guide.answer}</Text>
          {reply.guide.sources.map(source => (
            <TouchableOpacity key={source.id} accessibilityRole="link" onPress={() => {
              if (/^https:\/\//i.test(source.source_url)) {
                void Linking.openURL(source.source_url).catch(() => {});
              }
            }}>
              <Text style={styles.source}>{source.source_title} · {source.source_scope}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {reply.message && <Text style={[styles.body, styles.assistantBubble]}>{reply.message}</Text>}
      {reply.listing?.status === 'needs_location' && (
        <Text style={[styles.body, styles.assistantBubble]}>{reply.listing.message}</Text>
      )}
      {reply.listing?.status === 'success' && listings.length === 0 && (
        <Text style={[styles.body, styles.assistantBubble]}>Chưa có bài đăng phù hợp với điều kiện tìm kiếm.</Text>
      )}
      {listings.map((listing, index) => (
        <ListingCard key={listing.listingId} listing={listing} position={index + 1} openListing={openListing} />
      ))}
      {reply.listing_detail && <ListingCard listing={reply.listing_detail} openListing={openListing} />}
    </View>
  );
}

function ListingCard({ listing, position, openListing }: {
  listing: Listing;
  position?: number;
  openListing: (id: string) => void;
}) {
  const details = [
    listing.district,
    listing.distanceKm != null ? `${number.format(listing.distanceKm)} km` : null,
  ].filter(Boolean).join(' · ');
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={position ? `Xem bài đăng số ${position}` : 'Xem bài đăng'}
      style={styles.listing} onPress={() => openListing(listing.listingId)}>
      {listing.imageUrl ? <Image source={listing.imageUrl} style={styles.thumbnail} contentFit="cover" /> : null}
      <View style={styles.listingBody}>
        {position != null && <Text style={styles.listingTitle}>Bài {position}</Text>}
        {listing.items.map((item, index) => (
          <Text key={index} style={styles.body}>
            {item.wasteTypeName} · {number.format(item.quantity)} kg · {number.format(item.pricePerKg)} đ/kg
          </Text>
        ))}
        {details ? <Text style={styles.secondary}>{details}</Text> : null}
        <Text style={styles.actionText}>Xem bài đăng</Text>
      </View>
      <ChevronRight size={18} color={Colors.primary} />
    </TouchableOpacity>
  );
}

const { xs, sm, md, page, lg } = mobileSpacing;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: xs },
  headerTitle: { ...mobileType.navigation, flex: 1, textAlign: 'center', color: Colors.white },
  headerSpacer: { width: 44 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  messages: { paddingHorizontal: page, paddingVertical: md, gap: md, flexGrow: 1 },
  intro: { gap: sm, paddingTop: lg },
  introIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  introTitle: { ...mobileType.brand, color: Colors.text },
  body: { ...mobileType.body, color: Colors.text },
  secondary: { fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  example: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sm,
    borderRadius: 16, backgroundColor: Colors.card, minHeight: 48, padding: sm, borderWidth: 1, borderColor: Colors.border,
  },
  actionText: { fontSize: 14, fontWeight: '600', color: Colors.primary, flexShrink: 1 },
  turn: { gap: sm, alignItems: 'stretch' },
  assistantRow: { flexDirection: 'row', alignItems: 'flex-start', gap: xs },
  assistantAvatar: {
    width: 32, height: 32, borderRadius: 16, marginTop: 2,
    alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary,
  },
  assistantContent: { flex: 1, minWidth: 0 },
  userBubble: {
    alignSelf: 'flex-end', maxWidth: '88%', paddingHorizontal: md, paddingVertical: sm,
    borderRadius: 16, borderBottomRightRadius: 4, backgroundColor: Colors.primaryLight,
  },
  userBubbleText: { color: Colors.white },
  reply: { gap: xs },
  assistantBubble: {
    alignSelf: 'flex-start', maxWidth: '94%', paddingHorizontal: md, paddingVertical: sm, gap: xs,
    borderRadius: 16, borderBottomLeftRadius: 4, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
  },
  source: { color: Colors.primary, fontSize: 13, lineHeight: 19, textDecorationLine: 'underline' },
  listing: {
    flexDirection: 'row', alignItems: 'center', gap: sm, padding: sm, borderRadius: 16,
    backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border,
  },
  listingBody: { flex: 1, gap: 4 },
  listingTitle: { fontSize: 14, color: Colors.text, fontWeight: '700' },
  thumbnail: { width: 62, height: 62, borderRadius: 8, backgroundColor: Colors.background },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: xs },
  locationActions: { flexDirection: 'row', flexWrap: 'wrap', gap: xs, paddingHorizontal: page, paddingVertical: xs },
  outlineButton: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.primary, borderRadius: 12, backgroundColor: Colors.card,
  },
  error: { fontSize: 13, color: Colors.error, paddingHorizontal: 16, paddingVertical: 8 },
  turnError: { alignSelf: 'flex-end', maxWidth: '88%', fontSize: 13, color: Colors.error },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: xs, paddingHorizontal: page, paddingVertical: xs,
    borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white,
  },
  input: {
    flex: 1, minHeight: 44, maxHeight: 118, borderRadius: 12, paddingHorizontal: sm, paddingVertical: xs,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background, fontSize: 15, color: Colors.text,
  },
  send: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary },
  disabled: { opacity: 0.45 },
});
