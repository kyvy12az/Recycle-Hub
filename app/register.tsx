import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  Easing,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { User, Mail, Lock, Eye, EyeOff, ArrowRight, Check } from 'lucide-react-native';
import { Colors } from '@/constants/colors';
import AuthHero from '@/components/AuthHero';
import { authStyles, brandGradient, mobileSpacing } from '@/constants/auth-theme';
import { useAuth } from '@/contexts/AuthContext';
import Toast from 'react-native-toast-message';

export default function RegisterScreen() {
  const router = useRouter();
  const goToLogin = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/login');
    }
  };
  const insets = useSafeAreaInsets();
  const { register, isRegistering } = useAuth();

  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [slideAnim] = useState(() => new Animated.Value(40));

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 700, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [fadeAnim, slideAnim]);

  const passwordStrength = (() => {
    if (password.length === 0) return { level: 0, label: '', color: 'transparent' };
    if (password.length < 6) return { level: 1, label: 'Yếu', color: Colors.error };
    if (password.length < 10) return { level: 2, label: 'Trung bình', color: Colors.warning };
    return { level: 3, label: 'Mạnh', color: '#4CAF50' };
  })();

  const handleRegister = async () => {
    if (!name.trim()) {
      Toast.show({ type: 'error', text1: 'Thiếu thông tin', text2: 'Vui lòng nhập họ và tên' });
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      Toast.show({ type: 'error', text1: 'Email không hợp lệ', text2: 'Vui lòng kiểm tra lại định dạng email' });
      return;
    }
    if (password.length < 6) {
      Toast.show({ type: 'error', text1: 'Mật khẩu yếu', text2: 'Mật khẩu phải có ít nhất 6 ký tự' });
      return;
    }
    if (password !== confirmPassword) {
      Toast.show({ type: 'error', text1: 'Mật khẩu không khớp', text2: 'Xác nhận mật khẩu phải giống mật khẩu đã nhập' });
      return;
    }

    try {
      await register({ name: name.trim(), email: email.trim(), password });
      
      Toast.show({
        type: 'success',
        text1: 'Đăng ký thành công! 🎉',
        text2: 'Chào mừng bạn đến với cộng đồng tái chế.',
        visibilityTime: 3000,
      });
      
      // Chuyển hướng người dùng sau khi thành công (thường là vào Home)
      // router.replace('/(tabs)'); 
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'Đăng ký thất bại',
        text2: error.message || 'Không thể kết nối đến máy chủ. Vui lòng thử lại.',
      });
    }
  };

  const handleSocialLogin = (provider: 'google' | 'zalo') => {
    if (provider === 'google') {
      router.replace('/login');
      return;
    }
    Toast.show({
      type: 'info',
      text1: 'Thông báo',
      text2: 'Đăng nhập bằng Zalo chưa khả dụng.',
    });
  };

  const isDisabled = isRegistering;

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + mobileSpacing.lg }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AuthHero topInset={insets.top} />

          <View style={styles.formWrapper}>
            <Animated.View style={[styles.formSection, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
              <Text accessibilityRole="header" style={styles.welcomeText}>Tạo tài khoản</Text>
              <Text style={styles.subtitleText}>Tham gia cộng đồng tái chế Đà Nẵng.</Text>

              <View style={styles.inputGroup}>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel} accessible={false}>Họ và tên</Text>
                  <View style={[styles.inputContainer, name ? styles.inputActive : null]}>
                    <User size={20} color={name ? '#2E7D32' : Colors.textLight} />
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Họ và tên"
                      placeholder="Nhập họ và tên"
                      placeholderTextColor={Colors.textSecondary}
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                      editable={!isDisabled}
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.fieldLabel} accessible={false}>Email</Text>
                  <View style={[styles.inputContainer, email ? styles.inputActive : null]}>
                    <Mail size={20} color={email ? '#2E7D32' : Colors.textLight} />
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Email"
                      placeholder="ban@example.com"
                      placeholderTextColor={Colors.textSecondary}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!isDisabled}
                    />
                    {email.includes('@') && email.includes('.') && <Check size={18} color="#4CAF50" />}
                  </View>
                </View>

                <View>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel} accessible={false}>Mật khẩu (ít nhất 6 ký tự)</Text>
                    <View style={[styles.inputContainer, password ? styles.inputActive : null]}>
                      <Lock size={20} color={password ? '#2E7D32' : Colors.textLight} />
                      <TextInput
                        style={styles.input}
                        accessibilityLabel="Mật khẩu (ít nhất 6 ký tự)"
                        placeholder="Mật khẩu (ít nhất 6 ký tự)"
                        placeholderTextColor={Colors.textSecondary}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        editable={!isDisabled}
                      />
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onPress={() => setShowPassword(!showPassword)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        {showPassword ? <EyeOff size={20} color={Colors.textLight} /> : <Eye size={20} color={Colors.textLight} />}
                      </TouchableOpacity>
                    </View>
                  </View>
                  {password.length > 0 && (
                    <View style={styles.strengthRow}>
                      <View style={styles.strengthBarTrack}>
                        <View style={[styles.strengthBarFill, { width: `${(passwordStrength.level / 3) * 100}%`, backgroundColor: passwordStrength.color }]} />
                      </View>
                      <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>{passwordStrength.label}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.field}>
                  <Text style={styles.fieldLabel} accessible={false}>Xác nhận mật khẩu</Text>
                  <View style={[styles.inputContainer, confirmPassword ? styles.inputActive : null]}>
                    <Lock size={20} color={confirmPassword ? '#2E7D32' : Colors.textLight} />
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Xác nhận mật khẩu"
                      placeholder="Nhập lại mật khẩu"
                      placeholderTextColor={Colors.textSecondary}
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showPassword}
                      editable={!isDisabled}
                    />
                    {confirmPassword.length > 0 && confirmPassword === password && <Check size={18} color="#4CAF50" />}
                  </View>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.primaryButton, styles.registerButton, isDisabled && styles.primaryButtonDisabled]}
                onPress={handleRegister}
                disabled={isDisabled}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={brandGradient}
                  style={styles.primaryGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  {isRegistering ? (
                    <ActivityIndicator color={Colors.white} size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryButtonText}>Đăng ký</Text>
                      <ArrowRight size={20} color={Colors.white} />
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>hoặc tiếp tục với</Text>
                <View style={styles.dividerLine} />
              </View>

              <View style={styles.socialRow}>
                <TouchableOpacity style={styles.socialButton} onPress={() => handleSocialLogin('google')} disabled={isDisabled}>
                  <Image source={require('@/assets/images/icons/google.png')} style={styles.socialIcon} contentFit="contain" />
                  <Text style={styles.socialButtonText}>Google</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.socialButton} onPress={() => handleSocialLogin('zalo')} disabled={isDisabled}>
                  <Image source={require('@/assets/images/icons/zalo.webp')} style={styles.socialIcon} contentFit="contain" />
                  <Text style={styles.socialButtonText}>Zalo</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Đã có tài khoản? </Text>
                <TouchableOpacity onPress={goToLogin} disabled={isDisabled}>
                  <Text style={styles.footerLink}>Đăng nhập</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  ...authStyles,
  registerButton: { marginTop: mobileSpacing.lg },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingHorizontal: 4 },
  strengthBarTrack: { flex: 1, height: 4, backgroundColor: Colors.border, borderRadius: 2, overflow: 'hidden' },
  strengthBarFill: { height: '100%', borderRadius: 2 },
  strengthLabel: { fontSize: 12, fontWeight: '600' },
});
