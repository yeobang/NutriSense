import React, { useEffect, useRef } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Colors, Spacing, Typography } from '@/constants/theme';
import { SkeletonListItem } from '@/components/shared/SkeletonLoader';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProfile } from '@/hooks/useProfile';
import { useRecoveryToday } from '@/hooks/useRecoveryToday';
import {
  useSupplementLogs,
  type SupplementLogWithEntries,
} from '@/hooks/useSupplementLogs';
import {
  getInitials,
  getSupplementColor,
} from '@/lib/dashboard-utils';
import {
  getRecoveryStatusDisplay,
  getUncertaintyTag,
} from '@/lib/recovery-display';

// ─────────────────────────────────────────────────────────────────────────────
// Geometric tokens — exact pixel values so every circle / rounded-rect on this
// screen renders with consistent proportions. Avatar + bell + supplement row
// icon all use the CIRCLE token so they line up across rows. Content cards
// use the SOFT_RECT radius. Mixing within a row breaks visual rhythm.
// ─────────────────────────────────────────────────────────────────────────────
const SIZE_AVATAR = 40;
const SIZE_BELL = 40;
const SIZE_SUPP_ICON = 44; // perfect circle — radius derived below
const RADIUS_SOFT_RECT = 14;
const RADIUS_BUTTON = 16;

export default function DashboardScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const { logs, isLoading: logsLoading } = useSupplementLogs();
  const { summary: recovery, isLoading: recoveryLoading } = useRecoveryToday();
  const fadeIn = useRef(new Animated.Value(0)).current;

  const displayName = profile?.full_name ?? null;
  const initials = getInitials(displayName);
  const recoveryDisplay = getRecoveryStatusDisplay(recovery?.recovery_status);
  const uncertaintyTag = getUncertaintyTag(recovery?.uncertainty_level);

  useEffect(() => {
    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 400,
      useNativeDriver: true,
    }).start();
  }, [fadeIn]);

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {/* Top bar — greeting + avatar / bell row. No gradient, no badges. */}
        <View style={styles.topBar}>
          <View style={styles.topBarText}>
            <Text style={styles.greeting}>{t.dashboard.goodMorning}</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {displayName ?? t.dashboard.goodMorning}
            </Text>
          </View>
          <View style={styles.topBarActions}>
            <TouchableOpacity style={styles.bellBtn} activeOpacity={0.7}>
              <Ionicons
                name="notifications-outline"
                size={20}
                color={Colors.textPrimary}
              />
            </TouchableOpacity>
            <TouchableOpacity style={styles.avatarBtn} activeOpacity={0.7}>
              <Text style={styles.avatarText}>{initials}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Animated.View style={{ opacity: fadeIn }}>
          {/* Recovery hero — typography-driven, no ring, no fake score. */}
          <View style={styles.heroSection} testID="recovery-card">
            <Text style={styles.heroLabel}>오늘 컨디션</Text>
            {recoveryLoading ? (
              <Text style={styles.heroValueMuted}>불러오는 중…</Text>
            ) : (
              <Text style={styles.heroValue}>{recoveryDisplay.label}</Text>
            )}
            <Text style={styles.heroSub}>{recoveryDisplay.sub}</Text>
            {uncertaintyTag ? (
              <View style={styles.uncertaintyPill} testID="recovery-uncertainty">
                <View style={styles.uncertaintyDot} />
                <Text style={styles.uncertaintyText}>{uncertaintyTag}</Text>
              </View>
            ) : null}
          </View>

          {/* Inline stats row — text-only, no card / no decorative icon. */}
          <View style={styles.statsRow}>
            <InlineStat
              value={logsLoading ? '-' : String(logs.length)}
              label={t.dashboard.supplements}
            />
            <View style={styles.statsDivider} />
            <InlineStat
              value={logsLoading ? '-' : String(logs.length)}
              label={t.dashboard.taken}
            />
            <View style={styles.statsDivider} />
            <InlineStat value="12일" label={t.dashboard.streak} />
          </View>

          {/* Primary CTA — single dark button. No gradient. */}
          <TouchableOpacity
            style={styles.primaryCta}
            activeOpacity={0.85}
            onPress={() => router.push('/add-supplement')}
          >
            <View style={styles.primaryCtaIcon}>
              <Ionicons name="scan-outline" size={20} color="#fff" />
            </View>
            <View style={styles.primaryCtaText}>
              <Text style={styles.primaryCtaTitle}>{t.dashboard.scanLabel}</Text>
              <Text style={styles.primaryCtaSub}>{t.dashboard.scanSub}</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color="rgba(255,255,255,0.7)"
            />
          </TouchableOpacity>

          {/* Today's supplements */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {t.dashboard.todaysSupplements}
              </Text>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/supplements')}
                activeOpacity={0.6}
              >
                <Text style={styles.sectionLink}>{t.common.seeAll}</Text>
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
                <Text style={styles.emptyText}>
                  {t.supplements.noSupplementsText}
                </Text>
              </View>
            ) : (
              logs.slice(0, 4).map((log) => <SupplementRow key={log.id} log={log} />)
            )}
          </View>

          {/* Nutrient overview — only when at least one log exists.
              CLAUDE.md: never show fabricated numbers. */}
          {logs.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  {t.dashboard.nutrientOverview}
                </Text>
                <TouchableOpacity
                  onPress={() => router.push('/(tabs)/analysis')}
                  activeOpacity={0.6}
                >
                  <Text style={styles.sectionLink}>{t.common.fullReport}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.softCard}>
                <Text style={styles.softCardText}>
                  영양소 현황은 다음 분석 실행 후에 표시됩니다.
                </Text>
              </View>
            </View>
          ) : null}

          {/* Today insight — hidden until there's something to talk about. */}
          {logs.length > 0 ? (
            <View style={[styles.section, styles.lastSection]}>
              <Text style={styles.sectionTitle}>{t.dashboard.todayInsight}</Text>
              <View style={[styles.softCard, styles.insightCard]}>
                <View style={styles.insightHeader}>
                  <Text style={styles.insightTag}>{t.dashboard.aiInsight}</Text>
                </View>
                <Text style={styles.insightTitle}>아직 인사이트가 없습니다</Text>
                <Text style={styles.insightBody}>
                  영양제를 등록하고 분석을 실행하면 맞춤 인사이트가 여기에
                  표시됩니다.
                </Text>
                <TouchableOpacity
                  style={styles.insightAction}
                  onPress={() => router.push('/(tabs)/analysis')}
                  activeOpacity={0.6}
                >
                  <Text style={styles.insightActionText}>
                    분석 탭에서 시작하기
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={14}
                    color={Colors.primary}
                  />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function InlineStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.inlineStat}>
      <Text style={styles.inlineStatValue}>{value}</Text>
      <Text style={styles.inlineStatLabel}>{label}</Text>
    </View>
  );
}

function SupplementRow({ log }: { log: SupplementLogWithEntries }) {
  const firstEntry = log.nutrient_entries[0];
  const dose = firstEntry
    ? `${firstEntry.quantity ?? ''} ${firstEntry.unit ?? ''}`.trim()
    : null;
  const { color, iconColor } = getSupplementColor(log.name);

  return (
    <View style={styles.suppRow}>
      <View
        style={[
          styles.suppIcon,
          { backgroundColor: color },
        ]}
      >
        <Ionicons name="medical" size={20} color={iconColor} />
      </View>
      <View style={styles.suppInfo}>
        <Text style={styles.suppName} numberOfLines={1}>
          {log.name}
        </Text>
        <Text style={styles.suppMeta} numberOfLines={1}>
          {[dose, log.frequency].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textTertiary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.surface,
  },
  scroll: {
    paddingTop: 60,
    paddingBottom: Spacing.xxl,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.screen,
    paddingBottom: Spacing.lg,
  },
  topBarText: { flex: 1 },
  greeting: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
  },
  userName: {
    ...Typography.headingLarge,
    color: Colors.textPrimary,
    marginTop: 2,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  bellBtn: {
    width: SIZE_BELL,
    height: SIZE_BELL,
    borderRadius: SIZE_BELL / 2,
    backgroundColor: Colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: SIZE_AVATAR,
    height: SIZE_AVATAR,
    borderRadius: SIZE_AVATAR / 2,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  // Hero
  heroSection: {
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
  heroLabel: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    marginBottom: 6,
  },
  heroValue: {
    fontSize: 44,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -1,
    lineHeight: 52,
  },
  heroValueMuted: {
    fontSize: 44,
    fontWeight: '800',
    color: Colors.textTertiary,
    letterSpacing: -1,
    lineHeight: 52,
  },
  heroSub: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    marginTop: 8,
    lineHeight: 22,
  },
  uncertaintyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.warningLight,
    gap: 6,
  },
  uncertaintyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.warning,
  },
  uncertaintyText: {
    ...Typography.labelSmall,
    color: Colors.warning,
    letterSpacing: 0.4,
  },

  // Stats row
  statsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginHorizontal: Spacing.screen,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: RADIUS_SOFT_RECT,
  },
  inlineStat: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  inlineStatValue: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
  },
  inlineStatLabel: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
  },
  statsDivider: {
    width: 1,
    backgroundColor: Colors.borderLight,
  },

  // Primary CTA
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.screen,
    marginTop: Spacing.lg,
    padding: Spacing.md,
    backgroundColor: Colors.textPrimary,
    borderRadius: RADIUS_BUTTON,
    gap: Spacing.md,
  },
  primaryCtaIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: { flex: 1 },
  primaryCtaTitle: {
    ...Typography.headingSmall,
    color: Colors.textInverse,
  },
  primaryCtaSub: {
    ...Typography.bodySmall,
    color: 'rgba(255,255,255,0.65)',
    marginTop: 2,
  },

  // Section
  section: {
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.xl,
  },
  lastSection: {
    paddingBottom: Spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
  },
  sectionLink: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },

  // Supplement row
  suppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: RADIUS_SOFT_RECT,
    gap: Spacing.md,
  },
  suppIcon: {
    width: SIZE_SUPP_ICON,
    height: SIZE_SUPP_ICON,
    borderRadius: SIZE_SUPP_ICON / 2, // perfect circle
    alignItems: 'center',
    justifyContent: 'center',
  },
  suppInfo: { flex: 1, justifyContent: 'center' },
  suppName: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  suppMeta: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
    marginTop: 2,
  },

  skeletonItem: {
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: RADIUS_SOFT_RECT,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.sm,
  },

  // Empty states + soft cards
  emptyState: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
  },
  emptyText: {
    ...Typography.bodyMedium,
    color: Colors.textTertiary,
  },
  softCard: {
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: RADIUS_SOFT_RECT,
  },
  softCardText: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    lineHeight: 22,
  },

  // Insight
  insightCard: {
    gap: Spacing.sm,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  insightTag: {
    ...Typography.labelSmall,
    color: Colors.primary,
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  insightTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  insightBody: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    lineHeight: 22,
  },
  insightAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: Spacing.xs,
  },
  insightActionText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
});
