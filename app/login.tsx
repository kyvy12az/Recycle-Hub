import React, { useState, useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo';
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
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react-native';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { Colors } from '@/constants/colors';
import AuthHero from '@/components/AuthHero';
import { authStyles, brandGradient, mobileSpacing } from '@/constants/auth-theme';
import { useAuth } from '@/contexts/AuthContext';
import Toast from 'react-native-toast-message';

WebBrowser.maybeCompleteAuthSession();

const isExpoGo = Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo';
const supportsGoogleAuth =
  !isExpoGo && (Platform.OS === 'web' || requireOptionalNativeModule('ExpoApplication') !== null);
const googleRedirectOptions = { scheme: 'danangrecyclehub' };
const useGoogleAuthRequest: typeof import('expo-auth-session/providers/google').useAuthRequest =
  supportsGoogleAuth
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ? require('expo-auth-session/providers/google').useAuthRequest
    : () => [null, null, async () => ({ type: 'dismiss' })];

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, isLoggingIn, loginError, loginWithGoogle, isGoogleLogging, googleLoginError } = useAuth();

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [googleOauthLoading, setGoogleOauthLoading] = useState<boolean>(false);
  const [googleOauthError, setGoogleOauthError] = useState<string | null>(null);

  const isValidGoogleClientId = (value?: string) =>
    typeof value === 'string' && /\.apps\.googleusercontent\.com$/.test(value.trim());

  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || '';
  const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || '';
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';
  const expoClientId = process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID?.trim() || '';
  const iosClientIdFallback = iosClientId || webClientId || expoClientId || androidClientId;
  const androidClientPrefix = isValidGoogleClientId(androidClientId)
    ? androidClientId.replace('.apps.googleusercontent.com', '')
    : '';
  const androidRedirectUri = androidClientPrefix
    ? `com.googleusercontent.apps.${androidClientPrefix}:/oauthredirect`
    : undefined;

  const googleAuthConfig = {
    iosClientId: Platform.OS === 'ios' ? iosClientIdFallback || undefined : undefined,
    androidClientId: Platform.OS === 'android' ? androidClientId || undefined : undefined,
    webClientId: Platform.OS === 'web' ? webClientId || undefined : undefined,
    clientId: expoClientId || undefined,
    redirectUri: Platform.OS === 'android' ? androidRedirectUri : undefined,
    scopes: ['openid', 'profile', 'email'],
  };

  const [googleRequest, googleResponse, googlePromptAsync] =
    useGoogleAuthRequest(googleAuthConfig, googleRedirectOptions);

  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [slideAnim] = useState(() => new Animated.Value(40));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 700, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }),
    ]).start();

  }, [fadeAnim, slideAnim]);

  useEffect(() => {
    const decodeJwtPayload = (token: string) => {
      try {
        const payload = token.split('.')[1];
        if (!payload) return null;
        const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
        const padLength = (4 - (normalized.length % 4)) % 4;
        const padded = normalized.padEnd(normalized.length + padLength, '=');
        const json = globalThis.atob(padded);
        return JSON.parse(json) as Record<string, any>;
      } catch {
        return null;
      }
    };

    const completeGoogleSignIn = async () => {
      if (!googleResponse) return;

      if (googleResponse.type !== 'success') {
        setGoogleOauthLoading(false);
        if (googleResponse.type === 'error') {
          const providerError =
            (googleResponse.params as any)?.error_description ||
            (googleResponse.params as any)?.error ||
            'Đăng nhập Google thất bại';
          setGoogleOauthError(providerError);
        }
        return;
      }

      try {
        const auth = googleResponse.authentication;
        const accessToken = auth?.accessToken || (googleResponse.params as any)?.access_token;
        const idToken = auth?.idToken || (googleResponse.params as any)?.id_token;

        if (!idToken) throw new Error('Không lấy được Google idToken');

        const tokenPayload = decodeJwtPayload(idToken);
        let profile = {
          name: tokenPayload?.name || tokenPayload?.given_name || 'Google User',
          email: tokenPayload?.email || '',
          avatar: tokenPayload?.picture || null as string | null,
        };

        if (accessToken) {
          const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });

          if (!profileResponse.ok) throw new Error('Không thể lấy thông tin tài khoản Google');

          const profileData = await profileResponse.json();
          profile = {
            name: profileData.name || profileData.given_name || 'Google User',
            email: profileData.email || '',
            avatar: profileData.picture || null,
          };
        }

        if (!profile.email) throw new Error('Google không trả về email hợp lệ');

        loginWithGoogle({ idToken, profile });
        setGoogleOauthLoading(false);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Đăng nhập Google thất bại';
        setGoogleOauthError(errorMessage);
        setGoogleOauthLoading(false);
      }
    };

    void completeGoogleSignIn();
  }, [googleResponse, loginWithGoogle]);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Toast.show({
        type: 'error',
        text1: 'Lỗi nhập liệu',
        text2: 'Vui lòng điền đầy đủ email và mật khẩu.',
      });
      return;
    }

    try {
      await login({ email: email.trim(), password });

      Toast.show({
        type: 'success',
        text1: 'Đăng nhập thành công',
        text2: 'Chào mừng bạn quay trở lại! 👋',
        visibilityTime: 2000,
      });

      // điều hướng (nếu cần, thường AuthGate trong layout sẽ tự lo phần này)
      // router.replace('/'); 

    } catch (error: any) {

      Toast.show({
        type: 'error',
        text1: 'Đăng nhập thất bại',
        text2: error?.response?.data?.message || error?.message || 'Không thể kết nối tới máy chủ',
      });
    }
  };

  const handleSocialLogin = (provider: 'google' | 'zalo') => {
    if (provider === 'google') {
      if (!supportsGoogleAuth) {
        Toast.show({
          type: 'info',
          text1: 'Chế độ Expo Go',
          text2: 'Vui lòng dùng bản build chính thức để đăng nhập Google.',
        });
        return;
      }

      const platformClientId =
        Platform.OS === 'ios' ? iosClientIdFallback : Platform.OS === 'android' ? androidClientId : webClientId;

      if (!isValidGoogleClientId(platformClientId)) {
        Toast.show({
          type: 'error',
          text1: 'Lỗi cấu hình',
          text2: 'Thiếu hoặc sai Google Client ID.',
        });
        return;
      }

      setGoogleOauthError(null);
      setGoogleOauthLoading(true);
      void googlePromptAsync();
      return;
    }

    Toast.show({
      type: 'info',
      text1: 'Thông báo',
      text2: 'Đăng nhập bằng Zalo đang được phát triển.',
    });
  };

  const isDisabled = isLoggingIn || isGoogleLogging || googleOauthLoading;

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
              <Text accessibilityRole="header" style={styles.welcomeText}>Đăng nhập</Text>
              <Text style={styles.subtitleText}>Chào mừng bạn quay trở lại.</Text>

              <View style={styles.inputGroup}>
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
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.fieldLabel} accessible={false}>Mật khẩu</Text>
                  <View style={[styles.inputContainer, password ? styles.inputActive : null]}>
                    <Lock size={20} color={password ? '#2E7D32' : Colors.textLight} />
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Mật khẩu"
                      placeholder="Nhập mật khẩu"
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
              </View>

              <TouchableOpacity
                style={styles.forgotButton}
                onPress={() => router.push('/forgot-password' as any)}
                disabled={isDisabled}
              >
                <Text style={styles.forgotText}>Quên mật khẩu?</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryButton, isDisabled && styles.primaryButtonDisabled]}
                onPress={handleLogin}
                disabled={isDisabled}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={brandGradient}
                  style={styles.primaryGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  {isLoggingIn ? (
                    <ActivityIndicator color={Colors.white} size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryButtonText}>Đăng nhập</Text>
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
                <TouchableOpacity style={styles.socialButton} onPress={() => handleSocialLogin('google')} disabled={isDisabled || (supportsGoogleAuth && !googleRequest)}>
                  <Image source={require('@/assets/images/icons/google.png')} style={styles.socialIcon} contentFit="contain" />
                  <Text style={styles.socialButtonText}>Google</Text>
                  {(isGoogleLogging || googleOauthLoading) && <ActivityIndicator size="small" color={Colors.textSecondary} style={{ marginLeft: 4 }} />}
                </TouchableOpacity>

                <TouchableOpacity style={styles.socialButton} onPress={() => handleSocialLogin('zalo')} disabled={isDisabled}>
                  <Image source={require('@/assets/images/icons/zalo.webp')} style={styles.socialIcon} contentFit="contain" />
                  <Text style={styles.socialButtonText}>Zalo</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Chưa có tài khoản? </Text>
                <TouchableOpacity onPress={() => router.push('/register' as any)} disabled={isDisabled}>
                  <Text style={styles.footerLink}>Đăng ký ngay</Text>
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
  forgotButton: { alignSelf: 'flex-end', marginTop: mobileSpacing.sm, marginBottom: mobileSpacing.lg },
  forgotText: { fontSize: 14, color: Colors.primary, fontWeight: '700' },
});
