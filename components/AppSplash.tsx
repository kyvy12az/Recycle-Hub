import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Leaf, Recycle, Waves } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';

type AppSplashProps = {
  onFinish: () => void;
};

export default function AppSplash({ onFinish }: AppSplashProps) {
  const insets = useSafeAreaInsets();
  const [entrance] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let disposed = false;
    let animation: Animated.CompositeAnimation | undefined;

    const startAnimation = (reduceMotion: boolean) => {
      if (disposed) return;
      if (reduceMotion) entrance.setValue(1);

      animation = Animated.sequence([
        Animated.timing(entrance, {
          toValue: 1,
          duration: reduceMotion ? 0 : 650,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(reduceMotion ? 700 : 900),
        Animated.timing(exit, {
          toValue: 0,
          duration: reduceMotion ? 0 : 300,
          useNativeDriver: true,
        }),
      ]);
      animation.start(({ finished }) => {
        if (finished && !disposed) onFinish();
      });
    };

    void AccessibilityInfo.isReduceMotionEnabled().then(
      startAnimation,
      () => startAnimation(false),
    );

    return () => {
      disposed = true;
      animation?.stop();
    };
  }, [entrance, exit, onFinish]);

  return (
    <Animated.View
      style={[styles.container, { opacity: exit }]}
      accessibilityViewIsModal
      accessibilityLabel="DaNang Recycle Hub. Tái chế vì một Đà Nẵng xanh."
    >
      <LinearGradient
        colors={[Colors.backgroundLight, Colors.background, Colors.white]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.orbitLarge} pointerEvents="none" />
      <View style={styles.orbitSmall} pointerEvents="none" />
      <View style={styles.orbitBottom} pointerEvents="none" />

      <View style={[styles.page, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}>
        <Animated.View style={[styles.brandRow, { opacity: entrance }]}>
          <View style={styles.brandMark}><Recycle size={17} color={Colors.primary} strokeWidth={2.3} /></View>
          <Text style={styles.brandName}>DaNang Recycle Hub</Text>
        </Animated.View>

        <Animated.View style={[styles.center, {
          opacity: entrance,
          transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
        }]}>
          <View style={styles.visual}>
            <View style={styles.haloOuter} />
            <View style={styles.haloInner} />
            <Animated.View style={[styles.logoCard, {
              transform: [
                { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
              ],
            }]}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={styles.logo}
                contentFit="cover"
                accessible={false}
              />
            </Animated.View>
            <View style={[styles.floatIcon, styles.leaf]}><Leaf size={21} color={Colors.primary} strokeWidth={1.8} /></View>
            <View style={[styles.floatIcon, styles.sparkle]}><Waves size={21} color={Colors.accent} strokeWidth={1.8} /></View>
          </View>

          <Text style={styles.eyebrow}>ĐÀ NẴNG XANH HƠN MỖI NGÀY</Text>
          <Text style={styles.title}>DaNang</Text>
          <Text style={styles.titleAccent}>Recycle Hub</Text>
          <Text style={styles.caption}>Kiếm tiền từ rác · Bảo vệ biển Đà Nẵng</Text>
        </Animated.View>

        <Animated.View style={[styles.footer, { opacity: entrance }]}>
          <View style={styles.footerDivider} />
          <View style={styles.footerRow}>
            <Leaf size={14} color={Colors.primary} />
            <Text style={styles.footerText}>Tái chế vì một Đà Nẵng xanh</Text>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, zIndex: 99999, backgroundColor: Colors.background, overflow: 'hidden' },
  page: { flex: 1, paddingHorizontal: 28 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primarySurface },
  brandName: { flexShrink: 1, fontSize: 15, fontWeight: '800', letterSpacing: -0.3, color: Colors.primaryDark },
  orbitLarge: { position: 'absolute', width: 400, height: 400, borderRadius: 200, borderWidth: 1, borderColor: Colors.primaryBorder, right: -235, top: '16%' },
  orbitSmall: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: Colors.primarySurface, right: -110, top: -120 },
  orbitBottom: { position: 'absolute', width: 360, height: 360, borderRadius: 180, borderWidth: 1, borderColor: Colors.primaryBorder, left: -240, bottom: -110 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 20 },
  visual: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center', marginBottom: 25, flexShrink: 1 },
  haloOuter: { position: 'absolute', width: 218, height: 218, borderRadius: 109, borderWidth: 1, borderColor: Colors.primaryBorder },
  haloInner: { position: 'absolute', width: 186, height: 186, borderRadius: 93, backgroundColor: Colors.primarySurface },
  logoCard: { width: 148, height: 148, borderRadius: 34, borderWidth: 2, borderColor: Colors.white, overflow: 'hidden', backgroundColor: Colors.primary, elevation: 4, shadowColor: Colors.primaryDark, shadowOpacity: 0.14, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  logo: { width: '100%', height: '100%' },
  floatIcon: { position: 'absolute', width: 40, height: 40, borderRadius: 14, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  leaf: { top: 14, right: 12, transform: [{ rotate: '12deg' }] },
  sparkle: { bottom: 17, left: 9, transform: [{ rotate: '-12deg' }] },
  eyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1.7, color: Colors.primary, textAlign: 'center', marginBottom: 14 },
  title: { fontSize: 38, fontWeight: '800', letterSpacing: -1.2, color: Colors.primaryDark, textAlign: 'center' },
  titleAccent: { fontSize: 36, fontWeight: '800', letterSpacing: -1, color: Colors.primary, textAlign: 'center' },
  caption: { marginTop: 16, fontSize: 13, lineHeight: 20, color: Colors.textSecondary, textAlign: 'center' },
  footer: { alignItems: 'center', gap: 18 },
  footerDivider: { width: 36, height: 2, borderRadius: 1, backgroundColor: Colors.primaryBorder },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, backgroundColor: Colors.primarySurface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  footerText: { flexShrink: 1, fontSize: 12, color: Colors.primaryDark, textAlign: 'center' },
});
