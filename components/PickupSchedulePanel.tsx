import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarClock, X } from 'lucide-react-native';
import { io } from 'socket.io-client';
import Colors from '@/constants/colors';

type Schedule = {
  scheduledAt: string;
  address: string;
  proposedBy: string;
  status: 'proposed' | 'confirmed' | 'cancelled';
  revision: number;
};

export type PickupReminder = { _id: string; text: string; createdAt: string };
type Draft = { scheduledAt: string | null; address: string | null; addressSource: 'message' | 'listing' | null };
type Fields = { date: string; time: string; address: string };
type Props = {
  endpoint: string;
  apiBaseUrl: string;
  userId: string;
  getAuthToken: () => Promise<string | null>;
  editor: { messageId?: string } | null;
  onOpen: () => void;
  onClose: () => void;
  onReminder: (reminder: PickupReminder) => void;
};

const vietnamTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  day: '2-digit', month: '2-digit', year: 'numeric',
});

function toFields(value?: string | null, address = ''): Fields {
  const timestamp = value ? new Date(value) : null;
  if (!timestamp || !Number.isFinite(timestamp.getTime())) return { date: '', time: '', address };
  const parts = Object.fromEntries(vietnamTime.formatToParts(timestamp).map(part => [part.type, part.value]));
  return { date: `${parts.day}/${parts.month}/${parts.year}`, time: `${parts.hour}:${parts.minute}`, address };
}

export function pickupTimestamp(date: string, time: string): string | null {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/.exec(time.trim());
  if (!parts || !clock) return null;
  const [, day, month, year] = parts;
  const value = `${year}-${month}-${day}T${clock[0]}:00+07:00`;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.getTime() <= Date.now()) return null;
  return toFields(value).date === date.trim() ? value : null;
}

class PickupApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export default function PickupSchedulePanel({ endpoint, apiBaseUrl, userId, getAuthToken, editor, onOpen, onClose, onReminder }: Props) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [fields, setFields] = useState<Fields>({ date: '', time: '', address: '' });
  const [editingRevision, setEditingRevision] = useState(0);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [addressHint, setAddressHint] = useState('');
  const action = useRef(false);
  const draftFields = useRef<Fields>({ date: '', time: '', address: '' });
  const draftRevision = useRef(0);

  const request = useCallback(async function request<T>(path = '', body?: object, signal?: AbortSignal): Promise<T> {
    const token = await getAuthToken();
    if (!token) throw new PickupApiError('Vui lòng đăng nhập lại.', 401);
    const response = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new PickupApiError(data?.message || 'Không thể xử lý lịch thu gom.', response.status);
    return data;
  }, [endpoint, getAuthToken]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const { schedule: next, reminder, reminders } = await request<{
      schedule: Schedule | null; reminder?: PickupReminder | null; reminders?: PickupReminder[];
    }>('', undefined, signal);
    if (signal?.aborted) return null;
    setSchedule(current => next && (!current || next.revision >= current.revision) ? next : current);
    (reminders ?? (reminder ? [reminder] : [])).forEach(onReminder);
    return next;
  }, [request, onReminder]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const realtime = io(`${apiBaseUrl}/pickup-schedules`, {
      autoConnect: false,
      auth: (callback) => {
        void getAuthToken().then(token => {
          if (!controller.signal.aborted) callback({ token });
        }).catch(() => {
          if (!controller.signal.aborted) callback({});
        });
      },
    });
    let refreshing = false;
    let refreshAgain = false;
    const tick = async () => {
      if (controller.signal.aborted || AppState.currentState === 'background') return;
      if (refreshing) {
        refreshAgain = true;
        return;
      }
      refreshing = true;
      try {
        do {
          refreshAgain = false;
          await refresh(controller.signal).catch(() => { /* Explicit actions report errors. */ });
        } while (refreshAgain && !controller.signal.aborted);
      } finally {
        refreshing = false;
      }
    };
    realtime.on('connect', tick);
    realtime.on('pickup:changed', tick);
    realtime.connect();
    void tick();
    const timer = setInterval(() => { if (!realtime.connected) void tick(); }, 15000);
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void tick(); });
    return () => {
      controller.abort();
      realtime.disconnect();
      clearInterval(timer);
      resume.remove();
    };
  }, [apiBaseUrl, getAuthToken, refresh]));

  useEffect(() => {
    draftFields.current = toFields(schedule?.scheduledAt, schedule?.address);
    draftRevision.current = schedule?.revision ?? 0;
  }, [schedule]);

  // Snapshot the schedule each time the editor opens so a poll cannot overwrite user edits.
  useEffect(() => {
    if (!editor) return;
    const controller = new AbortController();
    setFields(draftFields.current);
    setEditingRevision(draftRevision.current);
    setError('');
    setAddressHint('');
    setLoadingDraft(Boolean(editor.messageId));
    if (editor.messageId) {
      void request<{ draft: Draft }>('/draft', { messageId: editor.messageId }, controller.signal)
        .then(({ draft }) => {
          if (controller.signal.aborted) return;
          setFields(toFields(draft.scheduledAt, draft.address ?? ''));
          if (draft.addressSource === 'listing') setAddressHint('Địa chỉ được gợi ý từ bài đăng. Hãy kiểm tra trước khi gửi.');
        })
        .catch(cause => {
          if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Hãy nhập lịch thủ công.');
        })
        .finally(() => { if (!controller.signal.aborted) setLoadingDraft(false); });
    }
    return () => controller.abort();
  }, [editor, request]);

  async function changeSchedule(path: string, body: object, inEditor = false) {
    if (action.current) return;
    action.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await request<{ schedule: Schedule }>(path, body);
      setSchedule(current => !current || response.schedule.revision >= current.revision ? response.schedule : current);
      if (inEditor) onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Không thể cập nhật lịch.';
      if (cause instanceof PickupApiError && cause.status === 409) {
        const current = await refresh().catch(() => null);
        if (inEditor && current) setEditingRevision(current.revision);
      }
      if (inEditor) setError(message);
      else Alert.alert('Lịch thu gom', message);
    } finally {
      action.current = false;
      setBusy(false);
    }
  }

  function submit() {
    const scheduledAt = pickupTimestamp(fields.date, fields.time);
    if (!scheduledAt || !fields.address.trim()) {
      setError('Nhập ngày, giờ trong tương lai và địa chỉ thu gom.');
      return;
    }
    void changeSchedule('', { scheduledAt, address: fields.address.trim(), revision: editingRevision }, true);
  }

  const display = toFields(schedule?.scheduledAt, schedule?.address);
  const expired = Boolean(schedule && new Date(schedule.scheduledAt).getTime() <= Date.now());
  const status = schedule?.status === 'cancelled' ? 'Đã hủy'
    : expired ? 'Đã qua giờ hẹn' : schedule?.status === 'confirmed' ? 'Đã xác nhận' : 'Chờ xác nhận';
  const canConfirm = schedule?.status === 'proposed' && schedule.proposedBy !== userId && !expired;

  return (
    <>
      {schedule && (
        <View style={styles.card}>
          <View style={styles.row}>
            <CalendarClock size={18} color={Colors.primary} />
            <Text style={styles.title}>Lịch thu gom</Text>
            <Text style={styles.status}>{status}</Text>
          </View>
          <Text style={styles.time}>{display.time} · {display.date}</Text>
          <Text style={styles.secondary} numberOfLines={2}>{schedule.address}</Text>
          <View style={styles.actions}>
            {canConfirm && (
              <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void changeSchedule('/confirm', { revision: schedule.revision })}>
                <Text style={styles.link}>Xác nhận</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onOpen}>
              <Text style={styles.link}>{expired || schedule.status === 'cancelled' ? 'Hẹn lại' : 'Đổi giờ'}</Text>
            </TouchableOpacity>
            {!expired && schedule.status !== 'cancelled' && (
              <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => {
                Alert.alert('Hủy lịch thu gom?', 'Lịch hẹn này sẽ bị hủy cho cả hai bên.', [
                  { text: 'Quay lại', style: 'cancel' },
                  { text: 'Hủy lịch', style: 'destructive', onPress: () => void changeSchedule('/cancel', { revision: schedule.revision }) },
                ]);
              }}>
                <Text style={styles.cancel}>Hủy lịch</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
      <Modal transparent visible={editor !== null} animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => { if (!busy) onClose(); }} />
          <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.row}>
              <Text style={styles.heading}>Hẹn thu gom</Text>
              <TouchableOpacity accessibilityLabel="Đóng lịch thu gom" accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.close}>
                <X color={Colors.primary} size={22} />
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
              {loadingDraft ? (
                <View style={styles.row}>
                  <ActivityIndicator color={Colors.primary} />
                  <Text style={styles.secondary}>Đang đọc tin nhắn…</Text>
                </View>
              ) : (
                <>
                  <View style={styles.row}>
                    <View style={styles.field}>
                      <Text style={styles.title}>Ngày</Text>
                      <TextInput accessibilityLabel="Ngày thu gom" placeholder="DD/MM/YYYY" value={fields.date}
                        onChangeText={date => setFields(current => ({ ...current, date }))} maxLength={10} style={styles.input} />
                    </View>
                    <View style={styles.field}>
                      <Text style={styles.title}>Giờ Việt Nam</Text>
                      <TextInput accessibilityLabel="Giờ thu gom" placeholder="HH:mm" value={fields.time}
                        onChangeText={time => setFields(current => ({ ...current, time }))} maxLength={5} style={styles.input} />
                    </View>
                  </View>
                  <Text style={styles.title}>Địa chỉ thu gom</Text>
                  <TextInput accessibilityLabel="Địa chỉ thu gom" placeholder="Nhập địa chỉ" value={fields.address}
                    onChangeText={address => setFields(current => ({ ...current, address }))} maxLength={400} multiline style={styles.input} />
                  {addressHint ? <Text style={styles.secondary}>{addressHint}</Text> : null}
                  {error ? <Text style={styles.cancel} accessibilityLiveRegion="polite">{error}</Text> : null}
                  <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={submit} style={styles.submit}>
                    {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.submitLabel}>Gửi lời hẹn</Text>}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginTop: 8, padding: 12, gap: 4, borderRadius: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: Colors.text, fontSize: 14, fontWeight: '600' },
  status: { marginLeft: 'auto', flexShrink: 1, color: Colors.primary, fontSize: 12, fontWeight: '600' },
  time: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  secondary: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 18, flexWrap: 'wrap' },
  link: { color: Colors.primary, fontSize: 14, fontWeight: '600', paddingVertical: 8 },
  cancel: { color: Colors.error, fontSize: 14, paddingVertical: 8 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: Colors.overlay },
  sheet: { paddingHorizontal: 16, paddingTop: 8, backgroundColor: Colors.white, maxHeight: '90%', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  heading: { flex: 1, color: Colors.text, fontSize: 18, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  form: { paddingBottom: 16, gap: 10 },
  field: { flex: 1, gap: 6 },
  input: { minHeight: 44, color: Colors.text, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, fontSize: 15 },
  submit: { backgroundColor: Colors.primary, borderRadius: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  submitLabel: { color: Colors.white, fontSize: 15, fontWeight: '600' },
});
