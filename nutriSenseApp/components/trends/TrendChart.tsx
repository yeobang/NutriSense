/**
 * TrendChart — lightweight bar/sparkline trend, pure React Native Views (no
 * native charting dependency, so it never affects the iOS build). Plots a
 * series of daily values with min/max scaling, highlights the latest bar, and
 * draws the personal-baseline (median) reference line.
 *
 * Conservative framing: this is a *trend* visual of the user's own data, not a
 * clinical chart. The screen that hosts it carries the reference disclaimer.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

export interface TrendPoint {
  date: string; // ISO YYYY-MM-DD
  value: number;
}

interface Props {
  title: string;
  unit: string;
  points: TrendPoint[];
  /** Lower is better (RHR) flips the accent direction; default higher-better. */
  betterWhen?: 'higher' | 'lower';
  accent?: string;
}

const CHART_HEIGHT = 96;

export function TrendChart({ title, unit, points, betterWhen = 'higher', accent = Colors.primary }: Props) {
  const valid = points.filter((p) => typeof p.value === 'number' && !Number.isNaN(p.value));

  if (valid.length < 2) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>데이터를 모으는 중이에요 (며칠 더 착용하면 추세가 보여요)</Text>
        </View>
      </View>
    );
  }

  const values = valid.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const latest = valid[valid.length - 1].value;
  const first = valid[0].value;
  const delta = latest - first;

  // Median reference line position (from the bottom of the chart).
  const medianFrac = (median - min) / span;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.latestWrap}>
          <Text style={[styles.latestValue, { color: accent }]}>
            {Number.isInteger(latest) ? latest : latest.toFixed(1)}
          </Text>
          <Text style={styles.unit}>{unit}</Text>
        </View>
      </View>

      <View style={styles.chartArea}>
        {/* personal-baseline (median) reference line */}
        <View style={[styles.medianLine, { bottom: 8 + medianFrac * CHART_HEIGHT }]} />
        <View style={styles.bars}>
          {valid.map((p, i) => {
            const frac = (p.value - min) / span;
            const h = Math.max(4, frac * CHART_HEIGHT);
            const isLast = i === valid.length - 1;
            return (
              <View
                key={p.date + i}
                style={[
                  styles.bar,
                  { height: h, backgroundColor: isLast ? accent : Colors.border },
                ]}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={styles.range}>최저 {fmt(min)} · 최고 {fmt(max)}</Text>
        <Text style={styles.range}>
          {valid.length}일 · 평소 {fmt(median)}{unit}
        </Text>
      </View>
    </View>
  );
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.card,
    gap: Spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  title: { ...Typography.headingSmall, color: Colors.textPrimary },
  latestWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  latestValue: { ...Typography.headingMedium },
  unit: { ...Typography.caption, color: Colors.textTertiary, marginBottom: 2 },
  chartArea: { height: CHART_HEIGHT + 16, justifyContent: 'flex-end' },
  medianLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Colors.textTertiary,
    opacity: 0.35,
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: CHART_HEIGHT,
  },
  bar: {
    flex: 1,
    borderRadius: 2,
    minWidth: 2,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  range: { ...Typography.caption, color: Colors.textSecondary },
  emptyBox: {
    height: CHART_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
  },
});
