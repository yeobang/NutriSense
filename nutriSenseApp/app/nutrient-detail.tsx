import React, { useRef, useEffect } from 'react';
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

const WEEKLY_DATA = [60, 72, 65, 78, 82, 79, 78];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_VALUE = 100;

const SUPPLEMENT_SOURCES = [
  { name: 'Vitamin D3', brand: 'Nature Made', contribution: 78, dose: '2000 IU' },
];

const INTERACTIONS = [
  { type: 'positive', nutrient: 'Calcium', desc: 'Vitamin D enhances calcium absorption' },
  { type: 'positive', nutrient: 'Magnesium', desc: 'Works synergistically for bone health' },
  { type: 'warning', nutrient: 'Vitamin A', desc: 'Excessive amounts may compete for absorption' },
];

export default function NutrientDetailScreen() {
  const { t } = useLanguage();
  const progressAnim = useRef(new Animated.Value(0)).current;
  const bar0 = useRef(new Animated.Value(0)).current;
  const bar1 = useRef(new Animated.Value(0)).current;
  const bar2 = useRef(new Animated.Value(0)).current;
  const bar3 = useRef(new Animated.Value(0)).current;
  const bar4 = useRef(new Animated.Value(0)).current;
  const bar5 = useRef(new Animated.Value(0)).current;
  const bar6 = useRef(new Animated.Value(0)).current;
  const barsAnim = [bar0, bar1, bar2, bar3, bar4, bar5, bar6];

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: 0.78,
      duration: 1000,
      useNativeDriver: false,
    }).start();

    barsAnim.forEach((anim, idx) => {
      Animated.timing(anim, {
        toValue: WEEKLY_DATA[idx] / MAX_VALUE,
        duration: 600,
        delay: 200 + idx * 80,
        useNativeDriver: false,
      }).start();
    });
  }, []);

  return (
    <View style={styles.container}>
      {/* Header */}
      <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Vitamin D</Text>
          <TouchableOpacity style={styles.infoBtn}>
            <Ionicons name="information-circle-outline" size={22} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Status badge */}
        <View style={styles.statusBadge}>
          <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
          <Text style={styles.statusText}>Adequate</Text>
        </View>

        {/* Big progress circle */}
        <View style={styles.progressSection}>
          <View style={styles.progressCircle}>
            <View style={styles.progressInner}>
              <Text style={styles.progressValue}>78%</Text>
              <Text style={styles.progressLabel}>{t.nutrientDetail.ofRDA}</Text>
            </View>
            <Animated.View
              style={[styles.progressArc, {
                borderColor: Colors.success,
                opacity: progressAnim,
              }]}
            />
          </View>
          <View style={styles.progressStats}>
            <ProgressStat label={t.nutrientDetail.current} value="1560 IU" color={Colors.success} />
            <ProgressStat label={t.nutrientDetail.target} value="2000 IU" color={Colors.accent} />
            <ProgressStat label={t.nutrientDetail.tolerableUL} value="4000 IU" color={Colors.warning} />
          </View>
        </View>
      </LinearGradient>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {/* Weekly chart */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t.nutrientDetail.thisWeek}</Text>
            <Text style={styles.sectionSub}>{t.nutrientDetail.dailyTrend}</Text>
          </View>
          <Card style={styles.chartCard}>
            <View style={styles.chart}>
              {WEEKLY_DATA.map((val, idx) => (
                <View key={idx} style={styles.barContainer}>
                  <Text style={styles.barValue}>{val}%</Text>
                  <View style={styles.barBg}>
                    <Animated.View style={[
                      styles.barFill,
                      {
                        backgroundColor: idx === 6 ? Colors.primary : Colors.accent,
                        height: barsAnim[idx].interpolate({
                          inputRange: [0, 1],
                          outputRange: ['0%', '100%'],
                        }),
                      }
                    ]} />
                  </View>
                  <Text style={[styles.dayLabel, idx === 6 && styles.dayLabelActive]}>{DAYS[idx]}</Text>
                </View>
              ))}
            </View>
            <View style={styles.rdaLine}>
              <View style={styles.rdaLineBar} />
              <Text style={styles.rdaLineText}>{t.nutrientDetail.rdaLine}</Text>
            </View>
          </Card>
        </View>

        {/* About */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.nutrientDetail.about} Vitamin D</Text>
          <Card style={styles.aboutCard}>
            <Text style={styles.aboutText}>{t.nutrientDetail.aboutVitD}</Text>
            <View style={styles.keyFacts}>
              <KeyFact icon="sunny-outline" label={t.nutrientDetail.sunlight} value={t.nutrientDetail.sunlightValue} />
              <KeyFact icon="flask-outline" label={t.nutrientDetail.form} value={t.nutrientDetail.formValue} />
              <KeyFact icon="nutrition-outline" label={t.nutrientDetail.fatSoluble} value={t.nutrientDetail.fatSolubleValue} />
            </View>
          </Card>
        </View>

        {/* Sources */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.nutrientDetail.yourSources}</Text>
          {SUPPLEMENT_SOURCES.map((s, idx) => (
            <Card key={idx} style={styles.sourceCard}>
              <View style={styles.sourceIcon}>
                <Ionicons name="medical" size={22} color={Colors.primary} />
              </View>
              <View style={styles.sourceInfo}>
                <Text style={styles.sourceName}>{s.name}</Text>
                <Text style={styles.sourceBrand}>{s.brand} • {s.dose}</Text>
              </View>
              <View style={styles.sourceContrib}>
                <Text style={styles.contribValue}>{s.contribution}%</Text>
                <Text style={styles.contribLabel}>{t.nutrientDetail.dailyIntake}</Text>
              </View>
            </Card>
          ))}
        </View>

        {/* Interactions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.nutrientDetail.interactions}</Text>
          {INTERACTIONS.map((item, idx) => (
            <Card key={idx} style={styles.interactionCard}>
              <View style={[
                styles.interactionIcon,
                { backgroundColor: item.type === 'positive' ? Colors.successLight : Colors.warningLight }
              ]}>
                <Ionicons
                  name={item.type === 'positive' ? 'link-outline' : 'warning-outline'}
                  size={18}
                  color={item.type === 'positive' ? Colors.success : Colors.warning}
                />
              </View>
              <View style={styles.interactionInfo}>
                <Text style={styles.interactionNutrient}>
                  {item.type === 'positive' ? '+ ' : '⚠ '}{item.nutrient}
                </Text>
                <Text style={styles.interactionDesc}>{item.desc}</Text>
              </View>
            </Card>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function ProgressStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.progressStat}>
      <View style={[styles.progressStatDot, { backgroundColor: color }]} />
      <Text style={styles.progressStatLabel}>{label}</Text>
      <Text style={[styles.progressStatValue, { color }]}>{value}</Text>
    </View>
  );
}

function KeyFact({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.keyFact}>
      <Ionicons name={icon} size={16} color={Colors.primary} />
      <View>
        <Text style={styles.keyFactLabel}>{label}</Text>
        <Text style={styles.keyFactValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    paddingTop: 56,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { ...Typography.headingLarge, color: '#fff' },
  infoBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(34,197,94,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    alignSelf: 'flex-start',
    marginBottom: Spacing.lg,
  },
  statusText: { fontSize: 13, fontWeight: '700', color: Colors.success },
  progressSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  progressCircle: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressInner: { alignItems: 'center', zIndex: 1 },
  progressValue: { fontSize: 28, fontWeight: '800', color: '#fff' },
  progressLabel: { fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  progressArc: {
    position: 'absolute',
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 7,
    borderTopColor: 'transparent',
    borderRightColor: 'transparent',
    transform: [{ rotate: '-135deg' }],
  },
  progressStats: { flex: 1, gap: Spacing.sm },
  progressStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  progressStatDot: { width: 8, height: 8, borderRadius: 4 },
  progressStatLabel: { fontSize: 12, color: 'rgba(255,255,255,0.6)', flex: 1 },
  progressStatValue: { fontSize: 13, fontWeight: '700' },
  section: { padding: Spacing.lg, paddingBottom: 0 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: Spacing.md },
  sectionTitle: { ...Typography.headingMedium, color: Colors.textPrimary, marginBottom: Spacing.md },
  sectionSub: { ...Typography.bodySmall, color: Colors.textTertiary },
  chartCard: { padding: Spacing.md },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 120,
    gap: 4,
  },
  barContainer: { flex: 1, alignItems: 'center', gap: 4 },
  barValue: { fontSize: 9, color: Colors.textTertiary },
  barBg: {
    flex: 1,
    width: '100%',
    backgroundColor: Colors.borderLight,
    borderRadius: 4,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  dayLabel: { fontSize: 10, color: Colors.textTertiary, fontWeight: '500' },
  dayLabelActive: { color: Colors.primary, fontWeight: '700' },
  rdaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  rdaLineBar: { flex: 1, height: 1.5, backgroundColor: Colors.warning, borderStyle: 'dashed' },
  rdaLineText: { fontSize: 10, color: Colors.warning, fontWeight: '600' },
  aboutCard: { gap: Spacing.md },
  aboutText: { ...Typography.bodyMedium, color: Colors.textSecondary, lineHeight: 22 },
  keyFacts: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.divider },
  keyFact: { alignItems: 'center', gap: 4 },
  keyFactLabel: { ...Typography.caption, color: Colors.textTertiary },
  keyFactValue: { ...Typography.labelSmall, color: Colors.textPrimary, textAlign: 'center' },
  sourceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
  },
  sourceIcon: {
    width: 46,
    height: 46,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceInfo: { flex: 1 },
  sourceName: { ...Typography.headingSmall, color: Colors.textPrimary },
  sourceBrand: { ...Typography.bodySmall, color: Colors.textTertiary, marginTop: 2 },
  sourceContrib: { alignItems: 'flex-end' },
  contribValue: { ...Typography.headingSmall, color: Colors.primary },
  contribLabel: { ...Typography.caption, color: Colors.textTertiary },
  interactionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
  },
  interactionIcon: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  interactionInfo: { flex: 1 },
  interactionNutrient: { ...Typography.labelLarge, color: Colors.textPrimary },
  interactionDesc: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
});
