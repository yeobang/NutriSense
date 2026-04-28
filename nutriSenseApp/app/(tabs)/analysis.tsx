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
import { useLanguage } from '@/contexts/LanguageContext';

const { width } = Dimensions.get('window');

const NUTRIENTS_DETAIL = [
  { name: 'Vitamin D', value: 78, rda: 800, unit: 'IU', status: 'adequate', category: 'Vitamins', sources: ['Vitamin D3', 'Sun exposure'] },
  { name: 'Vitamin C', value: 52, rda: 90, unit: 'mg', status: 'low', category: 'Vitamins', sources: ['Vitamin C capsule'] },
  { name: 'Vitamin B12', value: 95, rda: 2.4, unit: 'mcg', status: 'adequate', category: 'Vitamins', sources: ['B-complex'] },
  { name: 'Omega-3', value: 88, rda: 1600, unit: 'mg', status: 'adequate', category: 'Fatty Acids', sources: ['Fish Oil'] },
  { name: 'Magnesium', value: 34, rda: 420, unit: 'mg', status: 'low', category: 'Minerals', sources: ['Magnesium Glycinate'] },
  { name: 'Zinc', value: 72, rda: 11, unit: 'mg', status: 'adequate', category: 'Minerals', sources: ['Zinc picolinate'] },
  { name: 'Iron', value: 45, rda: 8, unit: 'mg', status: 'low', category: 'Minerals', sources: [] },
  { name: 'Calcium', value: 61, rda: 1000, unit: 'mg', status: 'moderate', category: 'Minerals', sources: ['Dairy foods'] },
];

export default function AnalysisScreen() {
  const { t } = useLanguage();
  const PERIODS = [t.analysis.week, t.analysis.month, t.analysis.threeMonths];
  const [period, setPeriod] = useState(PERIODS[0]);
  const scoreAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(scoreAnim, {
      toValue: 82,
      duration: 1200,
      useNativeDriver: false,
    }).start();
  }, []);

  const adequate = NUTRIENTS_DETAIL.filter(n => n.status === 'adequate').length;
  const low = NUTRIENTS_DETAIL.filter(n => n.status === 'low').length;
  const moderate = NUTRIENTS_DETAIL.filter(n => n.status === 'moderate').length;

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

        {/* Overall score */}
        <View style={styles.scoreSection}>
          <Card style={styles.scoreCard} variant="elevated">
            <View style={styles.scoreRow}>
              <View style={styles.scoreGrade}>
                <Text style={styles.gradeLetter}>B+</Text>
                <Text style={styles.gradeLabel}>{t.analysis.overallGrade}</Text>
              </View>
              <View style={styles.scoreDivider} />
              <View style={styles.scoreStats}>
                <ScoreStat color={Colors.success} count={adequate} label={t.analysis.adequate} />
                <ScoreStat color={Colors.warning} count={moderate} label={t.analysis.moderate} />
                <ScoreStat color={Colors.error} count={low} label={t.analysis.deficient} />
              </View>
            </View>
            <View style={styles.scoreBarContainer}>
              <View style={styles.scoreBarBg}>
                <Animated.View style={[styles.scoreBarFill, {
                  width: scoreAnim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
                }]} />
              </View>
              <Animated.Text style={styles.scorePercent}>
                {scoreAnim.interpolate({
                  inputRange: [0, 100],
                  outputRange: ['0%', '100%'],
                })}
              </Animated.Text>
            </View>
            <Text style={styles.scoreCaption}>{t.analysis.nutritionGood}</Text>
          </Card>
        </View>

        {/* Category breakdown */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.analysis.byCategory}</Text>
          <View style={styles.categoryCards}>
            <CategoryCard
              title={t.analysis.vitamins}
              score={75}
              color={Colors.accent}
              items={NUTRIENTS_DETAIL.filter(n => n.category === 'Vitamins').length}
            />
            <CategoryCard
              title={t.analysis.minerals}
              score={53}
              color={Colors.warning}
              items={NUTRIENTS_DETAIL.filter(n => n.category === 'Minerals').length}
            />
            <CategoryCard
              title={t.analysis.fattyAcids}
              score={88}
              color={Colors.success}
              items={NUTRIENTS_DETAIL.filter(n => n.category === 'Fatty Acids').length}
            />
          </View>
        </View>

        {/* Nutrient details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.analysis.nutrientBreakdown}</Text>
          <Card style={styles.nutrientListCard}>
            {NUTRIENTS_DETAIL.map((n, idx) => (
              <TouchableOpacity
                key={n.name}
                onPress={() => router.push('/nutrient-detail')}
                activeOpacity={0.8}
              >
                <NutrientDetailRow
                  nutrient={n}
                  isLast={idx === NUTRIENTS_DETAIL.length - 1}
                />
              </TouchableOpacity>
            ))}
          </Card>
        </View>

        {/* Recommendations */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.analysis.recommendations}</Text>
          <RecommendationCard
            icon="arrow-up-circle-outline"
            iconColor={Colors.warning}
            bgColor={Colors.warningLight}
            title={t.analysis.reco1Title}
            text={t.analysis.reco1Text}
          />
          <RecommendationCard
            icon="add-circle-outline"
            iconColor={Colors.error}
            bgColor={Colors.errorLight}
            title={t.analysis.reco2Title}
            text={t.analysis.reco2Text}
          />
          <RecommendationCard
            icon="checkmark-circle-outline"
            iconColor={Colors.success}
            bgColor={Colors.successLight}
            title={t.analysis.reco3Title}
            text={t.analysis.reco3Text}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function ScoreStat({ color, count, label }: { color: string; count: number; label: string }) {
  return (
    <View style={styles.scoreStat}>
      <View style={[styles.scoreStatDot, { backgroundColor: color }]} />
      <Text style={styles.scoreStatCount}>{count}</Text>
      <Text style={styles.scoreStatLabel}>{label}</Text>
    </View>
  );
}

function CategoryCard({ title, score, color, items }: { title: string; score: number; color: string; items: number }) {
  const barAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(barAnim, { toValue: score / 100, duration: 900, delay: 300, useNativeDriver: false }).start();
  }, []);

  return (
    <Card style={styles.catCard}>
      <View style={[styles.catIconBg, { backgroundColor: `${color}20` }]}>
        <Ionicons name="nutrition-outline" size={20} color={color} />
      </View>
      <Text style={styles.catTitle}>{title}</Text>
      <Text style={styles.catItems}>{items} nutrients</Text>
      <View style={styles.catBarBg}>
        <Animated.View style={[styles.catBarFill, {
          backgroundColor: color,
          width: barAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }]} />
      </View>
      <Text style={[styles.catScore, { color }]}>{score}%</Text>
    </Card>
  );
}

function NutrientDetailRow({ nutrient, isLast }: { nutrient: typeof NUTRIENTS_DETAIL[0]; isLast: boolean }) {
  const statusColors = { adequate: Colors.success, low: Colors.error, moderate: Colors.warning };
  const color = statusColors[nutrient.status as keyof typeof statusColors] || Colors.textSecondary;

  return (
    <View style={[styles.detailRow, !isLast && styles.detailRowBorder]}>
      <View style={styles.detailLeft}>
        <View style={[styles.detailDot, { backgroundColor: `${color}20` }]}>
          <View style={[styles.detailDotInner, { backgroundColor: color }]} />
        </View>
        <View>
          <Text style={styles.detailName}>{nutrient.name}</Text>
          <Text style={styles.detailCategory}>{nutrient.category}</Text>
        </View>
      </View>
      <View style={styles.detailRight}>
        <View style={[styles.detailBar]}>
          <View style={[styles.detailBarFill, {
            width: `${nutrient.value}%`,
            backgroundColor: color,
          }]} />
        </View>
        <Text style={[styles.detailPct, { color }]}>{nutrient.value}%</Text>
        <Ionicons name="chevron-forward" size={14} color={Colors.textTertiary} style={{ marginLeft: 4 }} />
      </View>
    </View>
  );
}

function RecommendationCard({ icon, iconColor, bgColor, title, text }: any) {
  return (
    <Card style={styles.recoCard}>
      <View style={[styles.recoIcon, { backgroundColor: bgColor }]}>
        <Ionicons name={icon} size={24} color={iconColor} />
      </View>
      <View style={styles.recoText}>
        <Text style={styles.recoTitle}>{title}</Text>
        <Text style={styles.recoDesc}>{text}</Text>
      </View>
    </Card>
  );
}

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
