/**
 * EnrichmentNudge — "having this data would make your read better" card.
 *
 * Rendered on the home tab when the recovery summary lists missing *enhancing*
 * signals (sleep, training load, respiration). It never blocks or errors — the
 * reading is still shown from the core signals; this just invites the user to
 * enrich it. Tapping a sleep suggestion routes to the HealthKit permission
 * screen where the user can review what NUTRISENSE reads.
 *
 * Copy is conservative per safety-copy-review (no medical claims).
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { PressableScale } from '@/components/shared/PressableScale';
import { enrichmentSuggestions } from '@/lib/enrichment-suggestions';

interface Props {
  missingSignals: string[] | undefined | null;
}

export function EnrichmentNudge({ missingSignals }: Props) {
  const suggestions = enrichmentSuggestions(missingSignals);
  if (suggestions.length === 0) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="sparkles-outline" size={16} color={Colors.primary} />
        <Text style={styles.headerText}>리딩을 더 정확하게</Text>
      </View>
      {suggestions.map((s) => (
        <PressableScale
          key={s.signal}
          onPress={() => {
            if (s.signal === 'sleep_hours') {
              router.push('/healthkit-permission');
            }
          }}
        >
          <View style={styles.row}>
            <View style={styles.iconWrap}>
              <Ionicons
                name={s.icon as keyof typeof Ionicons.glyphMap}
                size={18}
                color={Colors.primary}
              />
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.title}>{s.title}</Text>
              <Text style={styles.message}>{s.message}</Text>
            </View>
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.card,
    gap: Spacing.stack,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  headerText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...Typography.bodyMedium,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  message: {
    ...Typography.caption,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
