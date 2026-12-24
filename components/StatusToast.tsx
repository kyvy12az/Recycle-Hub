import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Info, TriangleAlert, X } from 'lucide-react-native';
import Animated, { Keyframe, ReduceMotion } from 'react-native-reanimated';
import type { ToastConfig, ToastConfigParams } from 'react-native-toast-message';
import { mobileSpacing } from '@/constants/auth-theme';
import { Colors } from '@/constants/colors';

const appearances = {
  success: { Icon: Check, color: Colors.white, background: Colors.primaryLight, label: 'Thành công' },
  error: { Icon: X, color: Colors.white, background: Colors.error, label: 'Lỗi' },
  info: { Icon: Info, color: Colors.accentDark, background: '#E1F5FE', label: 'Thông tin' },
  warning: { Icon: TriangleAlert, color: '#8A4B00', background: Colors.sand, label: 'Cảnh báo' },
} as const;

const iconEntrance = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.7 }] },
  70: { opacity: 1, transform: [{ scale: 1.08 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(240).reduceMotion(ReduceMotion.System);

function StatusToast({
  variant, isVisible, text1, text2, text1Style, text2Style, onPress,
}: ToastConfigParams<unknown> & { variant: keyof typeof appearances }) {
  const { Icon, color, background, label } = appearances[variant];
  return (
    <Pressable
      onPress={onPress}
      accessible={isVisible}
      accessibilityLiveRegion="polite"
      accessibilityLabel={[label, text1, text2].filter(Boolean).join('. ')}
      style={styles.card}
    >
      <Animated.View
        key={JSON.stringify([isVisible, text1, text2])}
        entering={isVisible ? iconEntrance : undefined}
        style={[styles.badge, { backgroundColor: background }]}
        accessible={false}
      >
        <Icon size={20} color={color} strokeWidth={2.6} />
      </Animated.View>
      <View style={styles.content}>
        {text1 ? <Text style={[styles.title, text1Style]}>{text1}</Text> : null}
        {text2 ? <Text style={[styles.message, text2Style]}>{text2}</Text> : null}
      </View>
    </Pressable>
  );
}

export const toastConfig: ToastConfig = {
  success: props => <StatusToast {...props} variant="success" />,
  error: props => <StatusToast {...props} variant="error" />,
  info: props => <StatusToast {...props} variant="info" />,
  warning: props => <StatusToast {...props} variant="warning" />,
};

const styles = StyleSheet.create({
  card: {
    width: '92%',
    maxWidth: 480,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: mobileSpacing.sm,
    paddingHorizontal: mobileSpacing.md,
    paddingVertical: mobileSpacing.sm,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    boxShadow: '0px 4px 12px rgba(0, 0, 0, 0.10)',
  },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700', color: Colors.text },
  message: { fontSize: 13, lineHeight: 18, color: Colors.textSecondary },
});
