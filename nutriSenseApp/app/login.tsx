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
        setAuthError(error.message);
        setIsAuthLoading(false);
        return;
      }
      // onAuthStateChange in AuthContext updates session; route to tabs.
      router.replace('/(tabs)');
    } else {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) {
        setAuthError(error.message);
        setIsAuthLoading(false);
        return;
      }
      // New user — route to profile setup before reaching the main tabs.
      router.replace('/profile-setup');
    }

    setIsAuthLoading(false);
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
          colors={['#0A1E45', '#1B4080']}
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
              <TouchableOpacity style={styles.forgotPassword}>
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

            {/* Divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t.login.continueWith}</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Social buttons */}
            <View style={styles.socialButtons}>
              <SocialButton icon="logo-apple" label={t.login.apple} />
              <SocialButton icon="logo-google" label={t.login.google} />
            </View>
          </View>
        </Animated.View>

        <Text style={styles.terms}>
          {t.login.terms}{' '}
          <Text style={styles.termsLink}>{t.login.termsLink}</Text>
          {' '}{t.login.and}{' '}
          <Text style={styles.termsLink}>{t.login.privacyLink}</Text>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SocialButton({ icon, label }: { icon: any; label: string }) {
  return (
    <TouchableOpacity style={styles.socialBtn} activeOpacity={0.8}>
      <Ionicons name={icon} size={20} color={Colors.textPrimary} />
      <Text style={styles.socialBtnText}>{label}</Text>
    </TouchableOpacity>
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
    paddingBottom: 80,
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
    fontSize: 13,
    color: 'rgba(255,255,255,0.6)',
    letterSpacing: 1,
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
    marginBottom: Spacing.lg,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.lg,
    gap: Spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  dividerText: {
    ...Typography.caption,
    color: Colors.textTertiary,
  },
  socialButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  socialBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  socialBtnText: {
    ...Typography.labelMedium,
    color: Colors.textPrimary,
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
    fontWeight: '500',
  },
});
