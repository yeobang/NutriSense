import React, { useRef, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { Button } from '@/components/shared/Button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSupplementLogs } from '@/hooks/useSupplementLogs';

const { width } = Dimensions.get('window');

export default function AnalysisScreen() {
  const { t } = useLanguage();
  const { logs, isLoading } = useSupplementLogs();
  const PERIODS = [t.analysis.week, t.analysis.month, t.analysis.threeMonths];
  const [period, setPeriod] = useState(PERIODS[0]);
  const scoreAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(scoreAnim, {
      toValue: 0,
      duration: 0,
      useNativeDriver: false,
    }).start();
  }, []);

  const hasData = logs.length > 0;

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {/* Header */}
        <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
          <Text style={styles.headerTitle}>{t.analysis.title}</Text>
          <Text style={styles.headerSub}>{t.analysis.lastUpdated}</Text>

          {/* Period selector */}
          <View style={styles.periodSelector}>
            {PERIODS.map(p => (
              <TouchableOpacity
                key={p}
                style={[styles.periodBtn, period === p && styles.periodBtnActive]}
                onPress={() => setPeriod(p)}
              >
                <Text style={[styles.periodText, period === p && styles.periodTextActive]}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </LinearGradient>

        {!hasData ? (
          /* Empty state — until the user actually logs at least one supplement,
             every row in this screen would be made up. Show a clear CTA instead. */
          <View style={styles.scoreSection}>
            <Card style={styles.emptyCard} variant="elevated">
              <Ionicons name="analytics-outline" size={36} color={Colors.primary} />
              <Text style={styles.emptyTitle}>아직 분석할 데이터가 없습니다</Text>
              <Text style={styles.emptyText}>
                영양제를 한 번 이상 등록해야 종합 등급, 카테고리별 점수, 영양소 세부 분석이 표시됩니다.
              </Text>
              <Button
                title="스캔하기"
                onPress={() => router.push('/add-supplement')}
                icon={<Ionicons name="scan-outline" size={18} color={Colors.textInverse} />}
                iconPosition="right"
              />
            </Card>
          </View>
        ) : (
          <>
            {/* Placeholder for future real-data sections — backend analysis_runs
                will feed these once at least one supplement is logged. */}
            <View style={styles.scoreSection}>
              <Card style={styles.scoreCard} variant="elevated">
                <Text style={styles.placeholderTitle}>분석을 실행해주세요</Text>
                <Text style={styles.placeholderText}>
                  현재 등록된 영양제 {logs.length}개가 있습니다. 분석 실행 기능은 곧 추가됩니다 — 그 전까지는 스캔 결과 화면에서 개별 미리보기를 확인할 수 있습니다.
                </Text>
              </Card>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

// Sub-components (ScoreStat / CategoryCard / NutrientDetailRow /
// RecommendationCard) used to render hardcoded mock numbers and were removed
// when the screen switched to real data. They will return when the analysis
// engine output is wired up.

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  headerTitle: { ...Typography.headingLarge, color: '#fff', marginBottom: 4 },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.55)', marginBottom: Spacing.md },
  periodSelector: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: BorderRadius.md,
    padding: 3,
  },
  periodBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: BorderRadius.sm - 1 },
  periodBtnActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  periodText: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.55)' },
  periodTextActive: { color: '#fff' },
  scoreSection: { paddingHorizontal: Spacing.lg, marginTop: -Spacing.sm, paddingTop: Spacing.md },
  scoreCard: { padding: Spacing.md, gap: Spacing.md },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  scoreGrade: { alignItems: 'center', minWidth: 70 },
  gradeLetter: {
    fontSize: 48,
    fontWeight: '800',
    color: Colors.primary,
    lineHeight: 52,
  },
  gradeLabel: { ...Typography.caption, color: Colors.textSecondary, marginTop: 2 },
  scoreDivider: { width: 1, height: 70, backgroundColor: Colors.border },
  scoreStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  scoreStat: { alignItems: 'center', gap: 4 },
  scoreStatDot: { width: 10, height: 10, borderRadius: 5 },
  scoreStatCount: { ...Typography.headingMedium, color: Colors.textPrimary },
  scoreStatLabel: { ...Typography.caption, color: Colors.textTertiary },
  scoreBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  scoreBarBg: {
    flex: 1,
    height: 8,
    backgroundColor: Colors.borderLight,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  scoreBarFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primary,
  },
  scorePercent: { ...Typography.labelMedium, color: Colors.primary, minWidth: 36 },
  scoreCaption: { ...Typography.bodySmall, color: Colors.textSecondary, lineHeight: 18 },
  emptyCard: {
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyTitle: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  emptyText: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.sm,
  },
  placeholderTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  placeholderText: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
    lineHeight: 20,
    marginTop: 4,
  },
  section: { padding: Spacing.lg, paddingBottom: 0 },
  sectionTitle: { ...Typography.headingMedium, color: Colors.textPrimary, marginBottom: Spacing.md },
  categoryCards: { flexDirection: 'row', gap: Spacing.sm },
  catCard: { flex: 1, padding: Spacing.sm, gap: 4, alignItems: 'center' },
  catIconBg: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  catTitle: { ...Typography.labelMedium, color: Colors.textPrimary, textAlign: 'center' },
  catItems: { ...Typography.caption, color: Colors.textTertiary },
  catBarBg: {
    width: '100%',
    height: 4,
    backgroundColor: Colors.borderLight,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
    marginTop: 6,
  },
  catBarFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  catScore: { ...Typography.labelMedium, marginTop: 2 },
  nutrientListCard: { padding: 0, overflow: 'hidden' },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
  },
  detailRowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.divider },
  detailLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  detailDot: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailDotInner: { width: 10, height: 10, borderRadius: 5 },
  detailName: { ...Typography.labelLarge, color: Colors.textPrimary },
  detailCategory: { ...Typography.caption, color: Colors.textTertiary, marginTop: 1 },
  detailRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailBar: {
    width: 60,
    height: 6,
    backgroundColor: Colors.borderLight,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  detailBarFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  detailPct: { ...Typography.labelMedium, minWidth: 30, textAlign: 'right' },
  recoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  recoIcon: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recoText: { flex: 1 },
  recoTitle: { ...Typography.headingSmall, color: Colors.textPrimary, marginBottom: 4 },
  recoDesc: { ...Typography.bodySmall, color: Colors.textSecondary, lineHeight: 18 },
});
