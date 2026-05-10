import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSupplementLogs, type SupplementLogWithEntries } from '@/hooks/useSupplementLogs';
import { useProfile } from '@/hooks/useProfile';
import { useRecoveryToday } from '@/hooks/useRecoveryToday';
import { useRecentStateToday } from '@/hooks/useRecentStateToday';
import { useAIExplanation } from '@/hooks/useAIExplanation';
import { SkeletonListItem } from '@/components/shared/SkeletonLoader';
import { RecentStatePromptCard } from '@/components/recovery/RecentStatePromptCard';
import { RecoveryTodayCard } from '@/components/recovery/RecoveryTodayCard';
import { getInitials, getSupplementColor } from '@/lib/dashboard-utils';

// Nutrient overview only renders once the user has at least one supplement
// log — otherwise we'd be showing fabricated numbers with no source.

export default function DashboardScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const { logs, isLoading: logsLoading } = useSupplementLogs();
  const recovery = useRecoveryToday();
  const recentState = useRecentStateToday();
  const ai = useAIExplanation();
  const fadeIn = useRef(new Animated.Value(0)).current;

  const displayName = profile?.full_name ?? null;
  const initials = getInitials(displayName);

  useEffect(() => {
    Animated.timing(fadeIn, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, []);

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header */}
        <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
          <View style={styles.circle1} />
          <View style={styles.circle2} />
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.greeting}>{t.dashboard.goodMorning}</Text>
              <Text style={styles.userName}>{displayName ?? t.dashboard.goodMorning}</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity style={styles.iconBtn}>
                <Ionicons name="notifications-outline" size={22} color="#fff" />
                <View style={styles.badge} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.avatarBtn}>
                <Text style={styles.avatarText}>{initials}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Score card removed in the wearable-first pivot — the legacy
              "82/100 +6 from yesterday" was fabricated and contradicted the
              CLAUDE.md no-fake-numbers rule. The RecoveryTodayCard below
              replaces it as the primary surface. */}
        </LinearGradient>

        <Animated.View style={{ opacity: fadeIn }}>
          {/* Daily subjective-state prompt — only renders when the user
              hasn't logged today. Drives subjective_state_alignment in the
              recovery engine away from `neutral`. */}
          <RecentStatePromptCard
            loggedToday={recentState.loggedToday}
            isLoading={recentState.isLoading}
            error={recentState.error}
          />

          {/* Today's recovery — wearable-first primary surface (CLAUDE.md
              wearable-recovery-spec). Renders skeleton / cold-start / error /
              ready states from the deterministic engine output + matched
              evidence cards + stack ↔ recovery cross-reference. */}
          <RecoveryTodayCard
            summary={recovery.data?.summary ?? null}
            evidenceCards={recovery.data?.evidence_cards ?? []}
            stackInsights={recovery.data?.stack_insights ?? []}
            isLoading={recovery.isLoading}
            error={recovery.error}
            onRetry={recovery.refetch}
            aiStatus={ai.status}
            aiData={ai.data}
            aiError={ai.error}
            onRequestAIExplanation={() => {
              const id = recovery.data?.summary?.id;
              if (id) ai.request(id);
            }}
          />

          {/* Stats row removed — "taken N today" was the stack length not
              actual intake-tracking data, and "12d streak" was hardcoded.
              Real stack count is visible in the supplements section below. */}

          {/* Quick add FAB section */}
          <View style={styles.section}>
            <TouchableOpacity
              style={styles.addButton}
              onPress={() => router.push('/add-supplement')}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#3F7D58', '#5C9B75']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.addButtonGradient}
              >
                <View style={styles.addButtonIcon}>
                  <Ionicons name="scan-outline" size={20} color="#fff" />
                </View>
                <View style={styles.addButtonText}>
                  <Text style={styles.addButtonTitle}>{t.dashboard.scanLabel}</Text>
                  <Text style={styles.addButtonSub}>{t.dashboard.scanSub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Today's supplements */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t.dashboard.todaysSupplements}</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/supplements')}>
                <Text style={styles.seeAll}>{t.common.seeAll}</Text>
              </TouchableOpacity>
            </View>
            {logsLoading ? (
              <>
                <SkeletonListItem style={styles.skeletonItem} />
                <SkeletonListItem style={styles.skeletonItem} />
                <SkeletonListItem style={styles.skeletonItem} />
              </>
            ) : logs.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="medical-outline" size={40} color={Colors.textTertiary} />
                <Text style={styles.emptyText}>{t.supplements.noSupplementsText}</Text>
              </View>
            ) : (
              logs.slice(0, 4).map(log => (
                <SupplementItem key={log.id} log={log} />
              ))
            )}
          </View>

          {/* Nutrient overview — only shown once the user has logged at least
              one supplement. Empty state is rendered above (in the supplements
              list) so we don't double up. */}
          {logs.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{t.dashboard.nutrientOverview}</Text>
                <TouchableOpacity onPress={() => router.push('/(tabs)/analysis')}>
                  <Text style={styles.seeAll}>{t.common.fullReport}</Text>
                </TouchableOpacity>
              </View>
              <Card style={styles.nutrientCard}>
                <Text style={styles.placeholderText}>
                  영양소 현황은 다음 분석 실행 후에 표시됩니다. 분석 탭에서 확인하세요.
                </Text>
              </Card>
            </View>
          ) : null}

          {/* Insight card — hidden until there's something to talk about. */}
          {logs.length > 0 ? (
            <View style={[styles.section, { paddingBottom: Spacing.xxl }]}>
              <Text style={styles.sectionTitle}>{t.dashboard.todayInsight}</Text>
              <Card style={styles.insightCard} variant="filled">
                <View style={styles.insightIconRow}>
                  <View style={styles.insightIcon}>
                    <Ionicons name="bulb-outline" size={20} color={Colors.primary} />
                  </View>
                  <View style={styles.insightBadge}>
                    <Text style={styles.insightBadgeText}>{t.dashboard.aiInsight}</Text>
                  </View>
                </View>
                <Text style={styles.insightTitle}>아직 인사이트가 없습니다</Text>
                <Text style={styles.insightText}>
                  영양제를 등록하고 분석을 실행하면 맞춤 인사이트가 여기에 표시됩니다.
                </Text>
                <TouchableOpacity style={styles.insightAction} onPress={() => router.push('/(tabs)/analysis')}>
                  <Text style={styles.insightActionText}>분석 탭에서 시작하기</Text>
                  <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
                </TouchableOpacity>
              </Card>
            </View>
          ) : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function SupplementItem({ log }: { log: SupplementLogWithEntries }) {
  const firstEntry = log.nutrient_entries[0];
  const dose = firstEntry
    ? `${firstEntry.quantity ?? ''} ${firstEntry.unit ?? ''}`.trim()
    : null;
  const { color, iconColor } = getSupplementColor(log.name);

  return (
    <Card style={styles.supplementItem}>
      <View style={[styles.suppIcon, { backgroundColor: color }]}>
        <Ionicons name="medical" size={20} color={iconColor} />
      </View>
      <View style={styles.suppInfo}>
        <Text style={styles.suppName}>{log.name}</Text>
        <Text style={styles.suppDose}>
          {dose ? `${dose} • ` : ''}{log.frequency ?? ''}
        </Text>
      </View>
      <TouchableOpacity style={styles.checkBtn}>
        <Ionicons name="ellipse-outline" size={26} color={Colors.border} />
      </TouchableOpacity>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scrollContent: { paddingBottom: 0 },
  header: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  circle1: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.04)',
    top: -60,
    right: -40,
  },
  circle2: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.03)',
    bottom: -30,
    left: -20,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xl,
  },
  greeting: { fontSize: 14, color: 'rgba(255,255,255,0.65)', letterSpacing: 0.5 },
  userName: { ...Typography.headingLarge, color: '#fff', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#3F7D58',
  },
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Typography.labelMedium, color: '#fff' },
  section: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  sectionTitle: { ...Typography.headingMedium, color: Colors.textPrimary },
  seeAll: { ...Typography.labelMedium, color: Colors.primary },
  addButton: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    ...(Shadows.medium as object),
  },
  addButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  addButtonIcon: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: { flex: 1 },
  addButtonTitle: { ...Typography.headingSmall, color: '#fff' },
  addButtonSub: { ...Typography.caption, color: 'rgba(255,255,255,0.65)', marginTop: 2 },
  supplementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  suppIcon: {
    width: 46,
    height: 46,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suppInfo: { flex: 1 },
  suppName: { ...Typography.headingSmall, color: Colors.textPrimary },
  suppDose: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
  checkBtn: { padding: 4 },
  skeletonItem: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.sm,
  },
  emptyText: { ...Typography.bodySmall, color: Colors.textTertiary },
  nutrientCard: { padding: Spacing.md, overflow: 'hidden' },
  placeholderText: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  nutrientRow: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  nutrientRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  nutrientLeft: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  nutrientName: { ...Typography.labelLarge, color: Colors.textPrimary },
  nutrientValue: { ...Typography.labelMedium, color: Colors.textSecondary },
  nutrientBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  nutrientBarBg: {
    flex: 1,
    height: 6,
    backgroundColor: Colors.borderLight,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  nutrientBarFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  nutrientStatus: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  nutrientStatusText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  insightCard: { gap: Spacing.sm },
  insightIconRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  insightIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Shadows.small as object),
  },
  insightBadge: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  insightBadgeText: { ...Typography.labelSmall, color: Colors.primary },
  insightTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  insightText: { ...Typography.bodyMedium, color: Colors.textSecondary, lineHeight: 22 },
  insightAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  insightActionText: { ...Typography.labelMedium, color: Colors.primary },
});
