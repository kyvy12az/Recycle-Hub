import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '@/constants/colors';
import { brandGradient, mobileSpacing, mobileType } from '@/constants/auth-theme';

export default function AuthHero({ topInset }: { topInset: number }) {
  return (
    <LinearGradient
      colors={brandGradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.header, { paddingTop: topInset + mobileSpacing.lg }]}
    >
      <View style={styles.brand}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="cover" accessible={false} />
        <View style={styles.copy}>
          <Text style={styles.brandName}>DaNang Recycle Hub</Text>
          <Text style={styles.tagline}>Kiếm tiền từ rác · Bảo vệ biển Đà Nẵng</Text>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: mobileSpacing.page, paddingBottom: 48, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  brand: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: mobileSpacing.sm },
  logo: { width: 58, height: 58 },
  copy: { flex: 1, gap: 4 },
  brandName: { ...mobileType.brand, color: Colors.white },
  tagline: { fontSize: 13, lineHeight: 18, color: Colors.white },
});
