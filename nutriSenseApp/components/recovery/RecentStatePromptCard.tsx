/**
 * RecentStatePromptCard — daily prompt banner.
 *
 * Shown ABOVE the RecoveryTodayCard when the user has not yet logged
 * subjective state for today. Tap → existing /recent-state-capture screen.
 *
 * The recovery engine's `subjective_state_alignment` is `neutral` until
 * the user reports something. Without this prompt, alignment would always
 * land at neutral, and the "wearable shows strain but you reported feeling
 * fine" signal would never fire — exactly the case the spec calls out as
 * useful for divergent uncertainty bumps.
 *
 * Hidden when:
 *   - Auth/session still loading (parent handles)
 *   - Today's row already exists (loggedToday=true)
 *   - The hook errored (we'd rather show nothing than a broken prompt)
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Card } from '@/components/shared/Card';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/theme';

interface Props {
  loggedToday: boolean;
  isLoading: boolean;
  error: Error | null;
}

export function RecentStatePromptCard({ loggedToday, isLoading, error }: Props) {
  // Conservative-by-default: anything other than "not logged" → show nothing.
  if (isLoading || error || loggedToday) return null;

  return (
    <TouchableOpacity
      onPress={() => router.push('/recent-state-capture')}
      activeOpacity={0.85}
      testID="recent-state-prompt"
    >
      <Card style={styles.card} variant="filled">
        <View style={styles.iconWrap}>
          <Ionicons name="happy-outline" size={20} color={Colors.primary} />
        </View>
        <View style={styles.body}>
          <Text style={styles.title}>오늘 컨디션 어떠세요?</Text>
          <Text style={styles.sub}>
            피로 / 스트레스 / 수면 등 짧게 알려주시면 회복 분석이 더 정확해져요.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
      </Card>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.lg,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  body: {
    flex: 1,
  },
  title: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  sub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
