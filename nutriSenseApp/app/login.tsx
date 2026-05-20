import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Button } from '@/components/shared/Button';
import { Input } from '@/components/shared/Input';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import { recordConsent } from '@/lib/backend-api';

function mapAuthError(msg: string): string {
  if (msg.includes('Invalid login credentials')) return '이메일 또는 비밀번호가 올바르지 않습니다.';
  if (msg.includes('Email not confirmed')) return '이메일 인증이 필요합니다. 받은 메일함을 확인해주세요.';
  if (msg.includes('User already registered')) return '이미 등록된 이메일입니다. 로그인을 시도해보세요.';
  if (msg.includes('Password should be at least')) return '비밀번호는 6자 이상이어야 합니다.';
  if (msg.includes('Unable to validate email')) return '올바른 이메일 형식을 입력해주세요.';
  if (msg.includes('signup is disabled')) return '현재 회원가입이 비활성화되어 있습니다.';
  return msg;
}

export default function LoginScreen() {
  const { t } = useLanguage();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.spring(slideUp, { toValue: 0, tension: 60, friction: 10, useNativeDriver: true }),
    ]).start();
  }, []);

  // Clear errors when switching between sign-in and sign-up.
  const handleTabSwitch = (toLogin: boolean) => {
    setIsLogin(toLogin);
    setAuthError(null);
  };

  const handleAuth = async () => {
    setAuthError(null);
    setIsAuthLoading(true);

    if (isLogin) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(mapAuthError(error.message));
        setIsAuthLoading(false);
        return;
      }
      // onAuthStateChange in AuthContext updates session; route to tabs.
      router.replace('/(tabs)');
    } else {
      const { data: signUpData, error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setAuthError(mapAuthError(error.message));
        setIsAuthLoading(false);
        return;
      }
      // Record mandatory consents immediately when a session is available.
      // If email confirmation is required, signUpData.session is null — skip.
      if (signUpData.session) {
        const consentSession = signUpData.session;
        const CONSENT_SCOPES = [
          'terms_of_service',
          'privacy_policy',
          'health_data_processing',
        ] as const;
        await Promise.allSettled(
          CONSENT_SCOPES.map((scope) =>
            recordConsent(consentSession, { scope, version: '1.0' }),
          ),
        );
      }
      // New user — route to profile setup before reaching the main tabs.
      router.replace('/profile-setup');
    }

    setIsAuthLoading(false);
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setAuthError('이메일을 먼저 입력해주세요.');
      return;
    }
    setAuthError(null);
    setIsAuthLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: 'nutrisenseapp://login',
    });
    setIsAuthLoading(false);
    if (error) {
      setAuthError(mapAuthError(error.message));
      return;
    }
    setAuthError('비밀번호 재설정 이메일을 보냈습니다. 받은 메일함을 확인해주세요.');
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top gradient header */}
        <LinearGradient
          colors={['#1F3329', '#3F7D58']}
          style={styles.topSection}
        >
          <View style={styles.circle1} />
          <View style={styles.circle2} />
          <Animated.View style={[styles.logoArea, { opacity: fadeIn }]}>
            <Image
              source={require('@/assets/images/nutrisense_logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.brandName}>NUTRISENSE</Text>
            <Text style={styles.tagline}>{t.login.tagline}</Text>
            <View style={styles.valuePropRow}>
              <ValueChip icon="pulse-outline" label="회복 분석" />
              <ValueChip icon="flask-outline" label="스택 점검" />
              <ValueChip icon="shield-checkmark-outline" label="에비던스" />
            </View>
          </Animated.View>
        </LinearGradient>

        {/* Form card */}
        <Animated.View style={[
          styles.formCard,
          { opacity: fadeIn, transform: [{ translateY: slideUp }] }
        ]}>
          {/* Tab switcher */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tab, isLogin && styles.tabActive]}
              onPress={() => handleTabSwitch(true)}
            >
              <Text style={[styles.tabText, isLogin && styles.tabTextActive]}>{t.login.signIn}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, !isLogin && styles.tabActive]}
              onPress={() => handleTabSwitch(false)}
            >
              <Text style={[styles.tabText, !isLogin && styles.tabTextActive]}>{t.login.createAccount}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.form}>
            {!isLogin && (
              <Input
                label={t.login.fullName}
                placeholder={t.login.fullNamePlaceholder}
                value={name}
                onChangeText={setName}
                leftIcon="person-outline"
                autoCapitalize="words"
              />
            )}

            <Input
              label={t.login.email}
              placeholder={t.login.emailPlaceholder}
              value={email}
              onChangeText={setEmail}
              leftIcon="mail-outline"
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Input
              label={t.login.password}
              placeholder={t.login.passwordPlaceholder}
              value={password}
              onChangeText={setPassword}
              leftIcon="lock-closed-outline"
              secureTextEntry
            />

            {isLogin && (
              <TouchableOpacity style={styles.forgotPassword} onPress={handleForgotPassword}>
                <Text style={styles.forgotText}>{t.login.forgotPassword}</Text>
              </TouchableOpacity>
            )}

            {/* Auth error */}
            {authError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={16} color={Colors.error} />
                <Text style={styles.errorText}>{authError}</Text>
              </View>
            )}

            <Button
              title={isLogin ? t.login.signIn : t.login.createAccount}
              onPress={handleAuth}
              loading={isAuthLoading}
              style={styles.authButton}
            />
          </View>
        </Animated.View>

        <Text style={styles.terms}>
          {t.login.terms}{' '}
          <Text style={styles.termsLink}>{t.login.termsLink}</Text>
          {` ${t.login.and} `}
          <Text style={styles.termsLink}>{t.login.privacyLink}</Text>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ValueChip({ icon, label }: { icon: any; label: string }) {
  return (
    <View style={styles.valueChip}>
      <Ionicons name={icon} size={11} color="rgba(255,255,255,0.85)" />
      <Text style={styles.valueChipText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  topSection: {
    paddingTop: 70,
    paddingBottom: 88,
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  circle1: {
    position: 'absolute',
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: 'rgba(255,255,255,0.04)',
    top: -80,
    right: -60,
  },
  circle2: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.03)',
    bottom: -50,
    left: -40,
  },
  logoArea: {
    alignItems: 'center',
  },
  logo: {
    width: 72,
    height: 72,
    tintColor: '#FFFFFF',
    marginBottom: 14,
  },
  brandName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 3,
    marginBottom: 6,
  },
  tagline: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  valuePropRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  valueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  valueChipText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    marginTop: -32,
    padding: Spacing.lg,
    paddingTop: Spacing.xl,
    ...(Shadows.large as object),
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.lg,
    padding: 4,
    marginBottom: Spacing.xl,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: BorderRadius.md,
  },
  tabActive: {
    backgroundColor: Colors.surface,
    ...(Shadows.small as object),
  },
  tabText: {
    ...Typography.labelLarge,
    color: Colors.textTertiary,
  },
  tabTextActive: {
    color: Colors.primary,
  },
  form: {
    gap: 0,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginTop: -8,
    marginBottom: Spacing.md,
    padding: 4,
  },
  forgotText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.errorLight ?? '#FEF2F2',
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  errorText: {
    ...Typography.bodySmall,
    color: Colors.error,
    flex: 1,
  },
  authButton: {
    marginTop: Spacing.sm,
    marginBottom: Spacing.md,
  },
  terms: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
  },
  termsLink: {
    color: Colors.primary,
    fontWeight: '600',
  },
});
