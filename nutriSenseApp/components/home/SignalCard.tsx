/**
 * SignalCard — one wearable signal with today's value + delta vs baseline.
 *
 * Renders inside the 3-column signal row directly under the hero. Each
 * card holds ONE answer: "수면 6시간 30분 · 평소보다 42분 짧음".
 * Missing data → "—" + soft "동기화 후" hint, never a fake number.
 *
 * Visual rules:
 *   - Geometry: 1px border, Radius.innerCard (14), Elevation.soft.
 *   - Type: label12 for the metric name, title28 for the value, caption11
 *     for the delta. Strict scale, no intermediate sizes.
 *   - Delta color: red when worse, neutral when within ±5%, green when better.
 *     We never moralize neutral signals — sleep -2 minutes is not "worse".
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Colors, Elevation, Radius, Spacing, Type } from '@/constants/theme';

export interface SignalCardProps {
  label: string; // e.g. "수면"
  value: string | null; // pre-formatted ("6시간 30분", "48ms", "67bpm")
  /** Direction the user "wants" — used to color the delta. */
  betterWhen?: 'higher' | 'lower' | 'neutral';
  /** Pre-formatted delta copy (e.g. "−42분"). null/undefined → hidden. */
  deltaLabel?: string | null;
  /** Numeric delta in percent (positive = increase). Used to pick color. */
  deltaPct?: number | null;
  /** Hint shown when value is null (cold-start / scope-denied). */
  emptyHint?: string;
}

function pickDeltaColor(
  deltaPct: number | null | undefined,
  betterWhen: 'higher' | 'lower' | 'neutral',
): string {
  if (deltaPct == null || betterWhen === 'neutral') return Colors.textTertiary;
  const abs = Math.abs(deltaPct);
  if (abs < 5) return Colors.textTertiary; // within noise band
  const movingUp = deltaPct > 0;
  const better = (movingUp && betterWhen === 'higher') || (!movingUp && betterWhen === 'lower');
  return better ? Colors.success : Colors.warning;
}

function pickArrowIcon(
  deltaPct: number | null | undefined,
): 'arrow-up' | 'arrow-down' | 'remove' {
  if (deltaPct == null) return 'remove';
  if (Math.abs(deltaPct) < 5) return 'remove';
  return deltaPct > 0 ? 'arrow-up' : 'arrow-down';
}

export function SignalCard({
  label,
  value,
  betterWhen = 'neutral',
  deltaLabel,
  deltaPct,
  emptyHint = '동기화 후 표시',
}: SignalCardProps) {
  const isEmpty = value == null;
  const deltaColor = pickDeltaColor(deltaPct, betterWhen);
  const arrow = pickArrowIcon(deltaPct);

  return (
    <View style={styles.card}>
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
      <Text style={[styles.value, isEmpty && styles.valueMuted]} numberOfLines={1}>
        {value ?? '—'}
      </Text>
      {isEmpty ? (
        <Text style={styles.emptyHint} numberOfLines={1}>{emptyHint}</Text>
      ) : deltaLabel ? (
        <View style={styles.deltaRow}>
          {arrow !== 'remove' ? (
            <Ionicons name={arrow} size={11} color={deltaColor} />
          ) : null}
          <Text style={[styles.delta, { color: deltaColor }]} numberOfLines={1}>
            {deltaLabel}
          </Text>
        </View>
      ) : (
        <View style={{ height: 16 }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.innerCard,
    backgroundColor: Colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderLight,
    gap: 4,
    ...(Elevation.soft as object),
  },
  label: { ...Type.label12, color: Colors.textSecondary },
  value: { ...Type.title20, color: Colors.textPrimary, marginTop: 2 },
  valueMuted: { color: Colors.textTertiary },
  emptyHint: { ...Type.caption11, color: Colors.textTertiary },
  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  delta: { ...Type.caption11, fontWeight: '600' },
});
