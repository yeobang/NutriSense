// TEMPORARY DIAGNOSTIC ErrorBoundary for Expo Router route-level errors
import { ScrollView } from 'react-native';
export function ErrorBoundary({ error }: { error: Error }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#8B0000', padding: 20 }}
      contentContainerStyle={{ justifyContent: 'center', paddingTop: 80 }}>
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 12 }}>
        ROUTE ERROR (Build 22 diagnostic)
      </Text>
      <Text style={{ color: '#ffcccc', fontSize: 13 }}>{error?.toString()}</Text>
      <Text style={{ color: '#ffaaaa', fontSize: 11, marginTop: 8 }}>{error?.stack}</Text>
    </ScrollView>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Colors, Typography } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';

export default function SplashScreen() {
  const { t } = useLanguage();
  // Auth state is bootstrapped from AsyncStorage by AuthProvider.
  // isLoading is true until the persisted session is resolved (<100 ms typical).
  const { session, isLoading: authLoading } = useAuth();
  const [splashDone, setSplashDone] = useState(false);

  // Logo starts visible-ish and almost full-size so there's no perceptible
  // "blank gradient → logo appears" gap on cold start. The spring just
  // settles the last 8% of the scale instead of doing the whole travel.
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const logoOpacity = useRef(new Animated.Value(0.15)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const dotsOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Compressed cascade — logo lands first (~160 ms total), name + tagline
    // follow tight on its heels (~340 ms by the time everything is in). The
    // old version felt slow because the logo had to travel 0.7→1.0 over a
    // springy 500ms curve while the brand sat invisible.
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 160,
        friction: 11,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 220,
        delay: 80,
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 200,
        delay: 160,
        useNativeDriver: true,
      }),
      Animated.timing(dotsOpacity, {
        toValue: 1,
        duration: 180,
        delay: 240,
        useNativeDriver: true,
      }),
    ]).start();

    // Minimum splash duration. 1100 ms gives the brand a moment to land
    // without feeling laggy on cold start. Trimmed from 1400 ms now that
    // the entrance is itself ~250 ms tighter.
    const timer = setTimeout(() => setSplashDone(true), 1100);
    return () => clearTimeout(timer);
  }, [logoScale, logoOpacity, textOpacity, taglineOpacity, dotsOpacity]);

  // Navigate once splash animation finishes AND auth state is known.
  useEffect(() => {
    if (!splashDone || authLoading) return;
    if (session) {
      router.replace('/(tabs)');
    } else {
      router.replace('/onboarding');
    }
  }, [splashDone, authLoading, session]);

  return (
    <LinearGradient
      colors={['#1F3329', '#3F7D58', '#5C9B75']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.container}
    >
      <View style={styles.content}>
        <Animated.View style={[styles.logoContainer, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}>
          <Image
            source={require('@/assets/images/nutrisense_logo.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>

        <Animated.Text style={[styles.brandName, { opacity: textOpacity }]}>
          NUTRISENSE
        </Animated.Text>

        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          {t.splash.tagline}
        </Animated.Text>
      </View>

      <Animated.View style={[styles.footer, { opacity: dotsOpacity }]}>
        <View style={styles.loadingDots}>
          <LoadingDot delay={0} />
          <LoadingDot delay={200} />
          <LoadingDot delay={400} />
        </View>
        <Text style={styles.versionText}>{t.splash.version}</Text>
      </Animated.View>
    </LinearGradient>
  );
}

function LoadingDot({ delay }: { delay: number }) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const animate = () => {
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 500, useNativeDriver: true }),
      ]).start(() => animate());
    };
    animate();
  }, []);

  return (
    <Animated.View style={[styles.dot, { opacity }]} />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  logoContainer: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  logo: {
    width: 110,
    height: 110,
    tintColor: '#FFFFFF',
  },
  brandName: {
    fontSize: 36,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 4,
    marginBottom: 12,
  },
  tagline: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.65)',
    letterSpacing: 1.5,
    fontWeight: '400',
  },
  footer: {
    paddingBottom: 48,
    alignItems: 'center',
    gap: 16,
  },
  loadingDots: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  versionText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    letterSpacing: 1,
  },
});
