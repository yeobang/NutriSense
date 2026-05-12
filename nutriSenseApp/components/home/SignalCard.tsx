/**
 * SignalCard — one wearable signal with today's value + delta vs baseline.
 *
 * Renders inside the 3-column signal row directly under the hero. Each
 * card holds: label (with a small ⓘ), value (auto-shrinking), delta vs
 * baseline, and a short window hint ("오늘 측정값" / "어젯밤"). Missing
 * data → "—" + soft "동기화 후" hint, never a fake number.
 *
 * Tap behavior: the whole card is pressable. Tap fires `onPress`, which the
 * home tab uses to open an Alert with the long-form definition (what this
 * signal is, what unit, what "평소" baseline window means). Without the
 * Alert the user gets bare numbers with no context — this is the fix for
 * "변이도가 뭔지 모르겠다" feedback.
 *
 * Visual rules:
 *   - Geometry: 1px hairline border, Radius.innerCard (14), Elevation.soft.
 *   - Value: starts at 18px bold + adjustsFontSizeToFit so "10시간 44분"
 *     never gets ellipsized inside the 3-column row.
 *   - Delta color: red when worse, neutral within ±5%, green when better.
 *     We never moralize neutral signals — sleep -2 minutes is not "worse".
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  /** Tiny line under the delta — "오늘 측정값", "어젯밤" etc. Optional. */
  windowHint?: string | null;
  /** Tap callback — opens the explanation Alert on the home tab. */
  onPress?: () => void;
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
  windowHint,
  onPress,
}: SignalCardProps) {
  const isEmpty = value == null;
  const deltaColor = pickDeltaColor(deltaPct, betterWhen);
  const arrow = pickArrowIcon(deltaPct);

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: Colors.borderLight }}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label} 정보 보기`}
    >
      <View style={styles.labelRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {onPress ? (
          <Ionicons
            name="information-circle-outline"
            size={12}
            color={Colors.textTertiary}
          />
        ) : null}
      </View>
      <Text
        style={[styles.value, isEmpty && styles.valueMuted]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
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
        <View style={{ height: 14 }} />
      )}
      {windowHint ? (
        <Text style={styles.windowHint} numberOfLines={1}>{windowHint}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: 12,
    borderRadius: Radius.innerCard,
    backgroundColor: Colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderLight,
    gap: 2,
    minHeight: 110,
    ...(Elevation.soft as object),
  },
  cardPressed: { opacity: 0.78 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  label: { ...Type.label12, color: Colors.textSecondary, flexShrink: 1 },
  // Smaller than title20 so "10시간 44분" / "심박변이도 999ms" fits one
  // line in a ~120px-wide cell. adjustsFontSizeToFit handles the very
  // longest edge cases.
  value: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: Colors.textPrimary,
    marginTop: 4,
    lineHeight: 22,
  },
  valueMuted: { color: Colors.textTertiary },
  emptyHint: { ...Type.caption11, color: Colors.textTertiary },
  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  delta: { ...Type.caption11, fontWeight: '600' },
  windowHint: {
    ...Type.caption11,
    color: Colors.textTertiary,
    marginTop: 4,
    opacity: 0.85,
  },
});
