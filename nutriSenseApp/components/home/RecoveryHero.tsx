/**
 * RecoveryHero — the answer-first home tab hero.
 *
 * Top half of the screen is dominated by ONE thing: today's recovery
 * status word at hero60. Below it, the single most important specific
 * reason that explains it (e.g. "HRV 평소보다 27% 낮음"). No 0-100 score,
 * no decorative ring — CLAUDE.md "specificity, not fabricated numbers".
 *
 * The background is a deep sage-green gradient by default. Status only
 * modulates the gradient stops within the green family — we never fall
 * back to gray, even on data-empty / insufficient states, because a
 * washed-out hero made the screen look broken (user feedback 2026-05-11).
 *
 * Loading state holds the same geometry to avoid layout shift.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { FadeIn } from '@/components/shared/FadeIn';
import { Radius, Spacing, Type } from '@/constants/theme';
import type {
  RecoveryStatus,
  UncertaintyLevel,
} from '@/lib/recovery-display';
import {
  getRecoveryStatusDisplay,
  getUncertaintyTag,
} from '@/lib/recovery-display';

type Accent = ReturnType<typeof getRecoveryStatusDisplay>['accent'];

interface RecoveryHeroProps {
  status: RecoveryStatus | null | undefined;
  uncertainty: UncertaintyLevel | null | undefined;
  /** The single most important specific reason — formatted upstream
   *  (e.g. "HRV 평소보다 27% 낮음"). Optional; hidden when empty / loading. */
  primaryReason?: string | null;
  /** Show "불러오는 중…" placeholder instead of the status label. */
  loading?: boolean;
  /** Show a small "데모" pill so demo data never gets confused with real. */
  demo?: boolean;
  greeting: string;
  userName: string;
  /** Render slot for the right side of the top row (bell, avatar). */
  topRight?: React.ReactNode;
  /** Tap on the status word fires this — opens the "회복 / 부담이 뭐예요?"
   *  explanation Alert on the home tab. */
  onPressStatus?: () => void;
}

/**
 * Gradient stops per status — always within the sage / forest family.
 * Strained warms up at the bottom; fresh brightens; muted stays the
 * canonical hero green.
 */
const GRADIENT: Record<Accent, readonly [string, string]> = {
  positive: ['#1F3329', '#5C9B75'] as const, // fresh — brighter middle
  neutral: ['#1F3329', '#3F7D58'] as const, // balanced — canonical
  caution: ['#1F3329', '#4A6F4F'] as const, // strained — slightly warmer / olive
  muted: ['#1F3329', '#3F7D58'] as const, // data missing — same as neutral, never gray
};

export function RecoveryHero({
  status,
  uncertainty,
  primaryReason,
  loading = false,
  demo = false,
  greeting,
  userName,
  topRight,
  onPressStatus,
}: RecoveryHeroProps) {
  const display = getRecoveryStatusDisplay(status);
  const uncertaintyTag = getUncertaintyTag(uncertainty);
  const colors = GRADIENT[display.accent];

  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={styles.container}
      testID="recovery-card"
    >
      {/* Soft ambient circles — borrowed from the previous header so the hero
          doesn't read as a flat color block. */}
      <View style={styles.ambientCircleTop} />
      <View style={styles.ambientCircleBottom} />

      {/* Top row — greeting + actions slot. Sits inside the hero so the
          colored surface flows under safe-area top inset. */}
      <FadeIn index={0}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {userName}
            </Text>
          </View>
          {topRight ? <View style={styles.topRight}>{topRight}</View> : null}
        </View>
      </FadeIn>

      {/* The answer */}
      <View style={styles.answerBlock}>
        <View style={styles.heroLabelRow}>
          <FadeIn index={1}>
            <Text style={styles.heroLabel}>오늘 훈련 판단</Text>
          </FadeIn>
          {demo ? (
            <FadeIn index={1}>
              <View style={styles.demoPill}>
                <Text style={styles.demoText}>데모</Text>
              </View>
            </FadeIn>
          ) : null}
        </View>
        <FadeIn index={2} translateY={8}>
          <Pressable
            onPress={onPressStatus}
            disabled={!onPressStatus}
            accessibilityRole={onPressStatus ? 'button' : undefined}
            accessibilityLabel="회복 상태 설명 보기"
            style={({ pressed }) => [
              styles.heroWordRow,
              pressed && onPressStatus ? styles.heroWordPressed : null,
            ]}
          >
            <Text
              style={styles.heroWord}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {loading ? '불러오는 중…' : display.label}
            </Text>
            {onPressStatus ? (
              <Ionicons
                name="information-circle-outline"
                size={20}
                color="rgba(255,255,255,0.65)"
                style={styles.heroWordInfo}
              />
            ) : null}
          </Pressable>
        </FadeIn>
        <FadeIn index={3}>
          <Text style={styles.heroSub}>
            {primaryReason ?? display.sub}
          </Text>
        </FadeIn>

        {uncertaintyTag ? (
          <FadeIn index={4}>
            <View style={styles.uncertaintyPill} testID="recovery-uncertainty">
              <View style={styles.uncertaintyDot} />
              <Text style={styles.uncertaintyText}>{uncertaintyTag}</Text>
            </View>
          </FadeIn>
        ) : null}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    borderBottomLeftRadius: Radius.card,
    borderBottomRightRadius: Radius.card,
    overflow: 'hidden',
  },
  ambientCircleTop: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(255,255,255,0.04)',
    top: -80,
    right: -50,
  },
  ambientCircleBottom: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.03)',
    bottom: -50,
    left: -30,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  greeting: { ...Type.body14, color: 'rgba(255,255,255,0.72)' },
  userName: { ...Type.title20, color: '#fff', marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },

  answerBlock: { paddingTop: Spacing.sm },
  heroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 4 },
  heroLabel: { ...Type.label12, color: 'rgba(255,255,255,0.72)' },
  heroWordRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  heroWordPressed: { opacity: 0.78 },
  heroWord: { ...Type.hero60, color: '#fff' },
  heroWordInfo: { marginTop: -18 },
  heroSub: { ...Type.body16, color: 'rgba(255,255,255,0.88)' },

  demoPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  demoText: { ...Type.caption11, color: '#fff', fontWeight: '700', letterSpacing: 0.5 },

  uncertaintyPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
    marginTop: Spacing.md,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  uncertaintyDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFE6A8' },
  uncertaintyText: { ...Type.caption11, color: '#fff', fontWeight: '600' },
});
