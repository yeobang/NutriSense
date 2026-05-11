/**
 * RecoveryHero — the answer-first home tab hero.
 *
 * Top half of the screen is dominated by ONE thing: today's recovery
 * status word at hero60. Below it, the single most important specific
 * reason that explains it (e.g. "HRV 평소보다 27% 낮음"). No 0-100 score,
 * no decorative ring — CLAUDE.md "specificity, not fabricated numbers".
 *
 * Background tint is driven by the status accent so the user sees
 * "어떤 날인지" before reading. Loading state holds the same geometry to
 * avoid layout shift.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FadeIn } from '@/components/shared/FadeIn';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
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
  greeting: string;
  userName: string;
  /** Render slot for the right side of the top row (bell, avatar). */
  topRight?: React.ReactNode;
}

const ACCENT_BG: Record<Accent, string> = {
  positive: '#E7F5EC', // pale sage — fresh
  neutral: '#EFF3EE', // off-white green — balanced
  caution: '#FCEFE0', // pale amber — strained
  muted: '#F1F2F0', // pale gray — insufficient / missing
};

const ACCENT_TEXT: Record<Accent, string> = {
  positive: '#1E5235',
  neutral: '#1F3329',
  caution: '#7A3D04',
  muted: '#5C6E63',
};

const ACCENT_HINT_DOT: Record<Accent, string> = {
  positive: Colors.primary,
  neutral: Colors.primary,
  caution: Colors.warning,
  muted: Colors.textTertiary,
};

export function RecoveryHero({
  status,
  uncertainty,
  primaryReason,
  loading = false,
  greeting,
  userName,
  topRight,
}: RecoveryHeroProps) {
  const display = getRecoveryStatusDisplay(status);
  const uncertaintyTag = getUncertaintyTag(uncertainty);
  const accent = display.accent;
  const bg = ACCENT_BG[accent];
  const fg = ACCENT_TEXT[accent];
  const dotColor = ACCENT_HINT_DOT[accent];

  return (
    <View style={[styles.container, { backgroundColor: bg }]} testID="recovery-card">
      {/* Top row — greeting + actions slot. Sits inside the hero so the
          colored surface flows under safe-area top inset. */}
      <FadeIn index={0}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: fg, opacity: 0.65 }]}>{greeting}</Text>
            <Text style={[styles.userName, { color: fg }]} numberOfLines={1}>
              {userName}
            </Text>
          </View>
          {topRight ? <View style={styles.topRight}>{topRight}</View> : null}
        </View>
      </FadeIn>

      {/* The answer */}
      <View style={styles.answerBlock}>
        <FadeIn index={1}>
          <Text style={[styles.heroLabel, { color: fg, opacity: 0.7 }]}>오늘 회복</Text>
        </FadeIn>
        <FadeIn index={2} translateY={8}>
          <Text
            style={[styles.heroWord, { color: fg }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {loading ? '불러오는 중…' : display.label}
          </Text>
        </FadeIn>
        <FadeIn index={3}>
          <Text style={[styles.heroSub, { color: fg, opacity: 0.85 }]}>
            {primaryReason ?? display.sub}
          </Text>
        </FadeIn>

        {uncertaintyTag ? (
          <FadeIn index={4}>
            <View
              style={[styles.uncertaintyPill, { backgroundColor: 'rgba(255,255,255,0.55)' }]}
              testID="recovery-uncertainty"
            >
              <View style={[styles.uncertaintyDot, { backgroundColor: dotColor }]} />
              <Text style={[styles.uncertaintyText, { color: fg }]}>{uncertaintyTag}</Text>
            </View>
          </FadeIn>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    borderBottomLeftRadius: Radius.card,
    borderBottomRightRadius: Radius.card,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xl,
  },
  greeting: { ...Type.body14 },
  userName: { ...Type.title20, marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },

  answerBlock: { paddingTop: Spacing.sm },
  heroLabel: { ...Type.label12, marginBottom: 4 },
  heroWord: { ...Type.hero60, marginBottom: 8 },
  heroSub: { ...Type.body16 },

  uncertaintyPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
    marginTop: Spacing.md,
  },
  uncertaintyDot: { width: 6, height: 6, borderRadius: 3 },
  uncertaintyText: { ...Type.caption11, fontWeight: '600' },
});
