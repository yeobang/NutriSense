/**
 * Trends tab — longitudinal view of the user's own wearable signals.
 *
 * Graphs the signals we already collect (HRV / resting HR / sleep / training
 * load) as 28-day trends from useHealthHistory. Advanced runner metrics
 * (VO2max, heart-rate recovery, pace-at-HR, cardiac drift, lactate-threshold
 * HR) are surfaced as a progressive-enhancement section: their display labels
 * already exist (recovery-display.ts), but they require workout data the user
 * may not have yet, so we nudge instead of erroring (recovery-dashboard-design.md).
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { useHealthHistory } from '@/hooks/useHealthHistory';
import { TrendChart, type TrendPoint } from '@/components/trends/TrendChart';

const WINDOW_DAYS = 28;

// Advanced runner metrics — labels already shipped in recovery-display.ts.
// Each needs workout / Apple-computed data; shown with an enrichment nudge.
const ADVANCED_METRICS = [
  { icon: 'speedometer-outline', name: 'VO2max 추세', need: '야외 러닝/걷기 기록' },
  { icon: 'heart-half-outline', name: '운동 후 심박 회복 (HRR)', need: '운동 기록' },
  { icon: 'walk-outline', name: '같은 심박, 더 빠른 페이스 (Pa:Hr)', need: '러닝 워크아웃' },
  { icon: 'trending-up-outline', name: '장거리 심박 드리프트', need: '장거리 러닝 기록' },
  { icon: 'pulse-outline', name: '역치 심박 (LT HR)', need: '고강도 인터벌 기록' },
] as const;

export default function TrendsScreen() {
  const { wearable, isLoading, error, refetch } = useHealthHistory(90);

  const series = useMemo(() => {
    const rows = [...wearable]
      .sort((a, b) => a.metric_date.localeCompare(b.metric_date))
      .slice(-WINDOW_DAYS);
    const pick = (key: 'hrv_sdnn_ms' | 'resting_hr_bpm' | 'sleep_hours' | 'training_load_7d'): TrendPoint[] =>
      rows
        .filter((r) => r[key] != null)
        .map((r) => ({ date: r.metric_date, value: r[key] as number }));
    return {
      hrv: pick('hrv_sdnn_ms'),
      rhr: pick('resting_hr_bpm'),
      sleep: pick('sleep_hours'),
      load: pick('training_load_7d'),
    };
  }, [wearable]);

  const hasAny = series.hrv.length + series.rhr.length + series.sleep.length > 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>추세</Text>
        <Text style={styles.subtitle}>내 기준선 대비 최근 {WINDOW_DAYS}일 흐름</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={Colors.primary} />
          </View>
        ) : error ? (
          <View style={styles.centerBox}>
            <Text style={styles.errorText}>추세를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</Text>
          </View>
        ) : !hasAny ? (
          <View style={styles.centerBox}>
            <Ionicons name="bar-chart-outline" size={40} color={Colors.textTertiary} />
            <Text style={styles.emptyText}>
              아직 표시할 추세가 없어요. Apple Watch를 며칠 착용하면 HRV·안정시 심박·수면 흐름이 그래프로 보여요.
            </Text>
          </View>
        ) : (
          <>
            <TrendChart title="심박변이도 (HRV)" unit="ms" points={series.hrv} betterWhen="higher" />
            <TrendChart title="안정시 심박" unit="bpm" points={series.rhr} betterWhen="lower" accent={Colors.warning} />
            <TrendChart title="수면 시간" unit="h" points={series.sleep} betterWhen="higher" />
            {series.load.length >= 2 ? (
              <TrendChart title="훈련 부하 (7일)" unit="" points={series.load} betterWhen="higher" />
            ) : null}
          </>
        )}

        {/* Advanced runner metrics — progressive enhancement */}
        <View style={styles.advancedCard}>
          <View style={styles.advancedHeader}>
            <Ionicons name="fitness-outline" size={16} color={Colors.primary} />
            <Text style={styles.advancedTitle}>고급 러너 지표</Text>
          </View>
          <Text style={styles.advancedDesc}>
            전문가 검토 기반 지표예요. 아래 데이터가 쌓이면 추세가 열립니다.
          </Text>
          {ADVANCED_METRICS.map((m) => (
            <View key={m.name} style={styles.advRow}>
              <Ionicons name={m.icon as keyof typeof Ionicons.glyphMap} size={18} color={Colors.textSecondary} />
              <Text style={styles.advName}>{m.name}</Text>
              <Text style={styles.advNeed}>{m.need} 필요</Text>
            </View>
          ))}
        </View>

        <Text style={styles.disclaimer}>
          내 wearable 데이터의 흐름을 보여주는 참고용 화면입니다. 진단·치료 판단이 아닙니다.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: Spacing.screen, paddingTop: 64, paddingBottom: Spacing.md },
  title: { ...Typography.displaySmall, color: Colors.textPrimary },
  subtitle: { ...Typography.bodyMedium, color: Colors.textSecondary, marginTop: 2 },
  scroll: { paddingHorizontal: Spacing.screen, paddingBottom: 120, gap: Spacing.md },
  centerBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 64, gap: Spacing.sm },
  emptyText: { ...Typography.bodyMedium, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  errorText: { ...Typography.bodyMedium, color: Colors.textSecondary, textAlign: 'center' },
  advancedCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.card,
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  advancedHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  advancedTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  advancedDesc: { ...Typography.caption, color: Colors.textSecondary, lineHeight: 18 },
  advRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 4 },
  advName: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1 },
  advNeed: { ...Typography.caption, color: Colors.textTertiary },
  disclaimer: { ...Typography.caption, color: Colors.textTertiary, textAlign: 'center', marginTop: Spacing.md },
});
