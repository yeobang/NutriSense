import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { FadeIn } from '@/components/shared/FadeIn';
import { PressableScale } from '@/components/shared/PressableScale';
import { SkeletonListItem } from '@/components/shared/SkeletonLoader';
import { CautionPill } from '@/components/home/CautionPill';
import { RecoveryHero } from '@/components/home/RecoveryHero';
import { SignalCard } from '@/components/home/SignalCard';
import {
  Colors,
  Radius,
  Spacing,
  Type,
} from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProfile } from '@/hooks/useProfile';
import { useRecoveryToday } from '@/hooks/useRecoveryToday';
import {
  useSupplementLogs,
  type SupplementLogWithEntries,
} from '@/hooks/useSupplementLogs';
import { getInitials, getSupplementColor } from '@/lib/dashboard-utils';
import {
  DEMO_RECOVERY_SUMMARY,
  DEMO_SIGNAL_VALUES,
  DEMO_SUPPLEMENT_LOGS,
  shouldUseDemoFallback,
} from '@/lib/dev-mock';
import {
  formatCautionSignalKo,
  pickPrimaryCautionSignal,
} from '@/lib/recovery-display';

// ─────────────────────────────────────────────────────────────────────────────
// Geometric tokens — every circle on this screen uses radius = size / 2.
// Every content tile uses Radius.innerCard. Same-row mixing of round + square
// is the bug class we're solving here.
// ─────────────────────────────────────────────────────────────────────────────
const SIZE_AVATAR = 40;
const SIZE_BELL = 40;
const SIZE_SUPP_ICON = 44;

function formatHours(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm === 0 ? `${hh}시간` : `${hh}시간 ${mm}분`;
}

function formatDeltaMinutes(deltaMin: number): string {
  const sign = deltaMin > 0 ? '+' : '−';
  const abs = Math.abs(deltaMin);
  return `${sign}${abs}분`;
}

function formatDeltaPct(deltaPct: number, unit = '%'): string {
  const sign = deltaPct > 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(deltaPct))}${unit}`;
}

function formatDeltaBpm(deltaBpm: number): string {
  const sign = deltaBpm > 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(deltaBpm))}bpm`;
}

export default function DashboardScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const { logs: realLogs, isLoading: logsLoading } = useSupplementLogs();
  const { summary: realRecovery, isLoading: recoveryLoading } = useRecoveryToday();

  // Dev fallback — fixture data so the wearable-first design path is visible
  // before the HealthKit dev build (B010) ships. Hidden in production builds.
  const useDemo = shouldUseDemoFallback();
  const usingDemoRecovery = useDemo && !realRecovery && !recoveryLoading;
  const usingDemoLogs = useDemo && realLogs.length === 0 && !logsLoading;

  const recovery = usingDemoRecovery ? DEMO_RECOVERY_SUMMARY : realRecovery;
  const logs = usingDemoLogs
    ? (DEMO_SUPPLEMENT_LOGS as unknown as SupplementLogWithEntries[])
    : realLogs;
  const signalMetrics = usingDemoRecovery ? DEMO_SIGNAL_VALUES : null;
  const isDemo = usingDemoRecovery || usingDemoLogs;

  const displayName = profile?.full_name ?? t.dashboard.goodMorning;
  const initials = getInitials(profile?.full_name ?? null);

  // The answer that goes under the status word — single most important
  // specific reason, derived from caution signals. Falls back to status sub.
  const primarySignal = pickPrimaryCautionSignal(recovery?.caution_signals);
  const primaryReason = formatCautionSignalKo(primarySignal);

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {/* Hero — answer-first: status word + most important specific reason. */}
        <RecoveryHero
          status={recovery?.recovery_status}
          uncertainty={recovery?.uncertainty_level}
          primaryReason={primaryReason}
          loading={recoveryLoading}
          demo={isDemo}
          greeting={t.dashboard.goodMorning}
          userName={displayName}
          topRight={
            <>
              <PressableScale style={{ marginRight: Spacing.xs }}>
                <View style={styles.bellBtn}>
                  <Ionicons
                    name="notifications-outline"
                    size={20}
                    color="#fff"
                  />
                </View>
              </PressableScale>
              <PressableScale>
                <View style={styles.avatarBtn}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
              </PressableScale>
            </>
          }
        />

        {/* Core signals — sleep / HRV / RHR with delta vs baseline. */}
        <FadeIn index={5} style={styles.signalRow}>
          <SignalCard
            label="수면"
            value={signalMetrics ? formatHours(signalMetrics.sleep_today_hours) : null}
            betterWhen="higher"
            deltaLabel={
              signalMetrics
                ? formatDeltaMinutes(
                    Math.round((signalMetrics.sleep_today_hours - signalMetrics.sleep_baseline_hours) * 60),
                  )
                : null
            }
            deltaPct={
              signalMetrics
                ? ((signalMetrics.sleep_today_hours - signalMetrics.sleep_baseline_hours) /
                    signalMetrics.sleep_baseline_hours) *
                  100
                : null
            }
          />
          <SignalCard
            label="심박변이도"
            value={signalMetrics ? `${Math.round(signalMetrics.hrv_today_ms)}ms` : null}
            betterWhen="higher"
            deltaLabel={
              signalMetrics
                ? formatDeltaPct(
                    ((signalMetrics.hrv_today_ms - signalMetrics.hrv_baseline_ms) /
                      signalMetrics.hrv_baseline_ms) *
                      100,
                  )
                : null
            }
            deltaPct={
              signalMetrics
                ? ((signalMetrics.hrv_today_ms - signalMetrics.hrv_baseline_ms) /
                    signalMetrics.hrv_baseline_ms) *
                  100
                : null
            }
          />
          <SignalCard
            label="안정시 심박"
            value={signalMetrics ? `${Math.round(signalMetrics.rhr_today_bpm)}bpm` : null}
            betterWhen="lower"
            deltaLabel={
              signalMetrics
                ? formatDeltaBpm(signalMetrics.rhr_today_bpm - signalMetrics.rhr_baseline_bpm)
                : null
            }
            deltaPct={
              signalMetrics
                ? ((signalMetrics.rhr_today_bpm - signalMetrics.rhr_baseline_bpm) /
                    signalMetrics.rhr_baseline_bpm) *
                  100
                : null
            }
          />
        </FadeIn>

        {/* Caution signals — horizontal carousel. Hidden when none. */}
        {recovery?.caution_signals?.length ? (
          <FadeIn index={6}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>회복 신호</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carousel}
              decelerationRate="fast"
            >
              {recovery.caution_signals.map((s, idx) => {
                const title = formatCautionSignalKo(s) ?? '회복 신호';
                // Title already carries the full Korean sentence with the
                // delta; we deliberately omit body to avoid leaking raw
                // backend field codes (hrv_sdnn_ms etc.) into user-facing
                // copy. Severity color tells the reader the rest.
                return (
                  <CautionPill
                    key={`${s.code}-${idx}`}
                    severity={s.severity}
                    title={title}
                  />
                );
              })}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* Focus areas — chip row. Hidden when none. */}
        {recovery?.suggested_focus_areas?.length ? (
          <FadeIn index={7}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {recovery.suggested_focus_areas.map((area) => (
                <View key={area} style={styles.chip}>
                  <Text style={styles.chipText}>{formatFocusArea(area)}</Text>
                </View>
              ))}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* Stack preview */}
        <FadeIn index={8}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>{t.dashboard.todaysSupplements}</Text>
            <PressableScale onPress={() => router.push('/(tabs)/supplements')}>
              <Text style={styles.sectionLink}>{t.common.seeAll}</Text>
            </PressableScale>
          </View>
          {logsLoading ? (
            <View style={styles.skeletonStack}>
              <SkeletonListItem style={styles.skeletonItem} />
              <SkeletonListItem style={styles.skeletonItem} />
              <SkeletonListItem style={styles.skeletonItem} />
            </View>
          ) : logs.length === 0 ? (
            <PressableScale onPress={() => router.push('/add-supplement')}>
              <View style={styles.emptyStack}>
                <Ionicons name="add-circle-outline" size={20} color={Colors.primary} />
                <Text style={styles.emptyStackText}>
                  {t.supplements.noSupplementsText}
                </Text>
              </View>
            </PressableScale>
          ) : (
            <View style={{ paddingHorizontal: Spacing.lg }}>
              {logs.slice(0, 4).map((log) => (
                <SupplementRow key={log.id} log={log} />
              ))}
            </View>
          )}
        </FadeIn>

        {/* Scan CTA */}
        <FadeIn index={9}>
          <PressableScale onPress={() => router.push('/add-supplement')}>
            <View style={styles.primaryCta}>
              <View style={styles.primaryCtaIcon}>
                <Ionicons name="scan-outline" size={20} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.primaryCtaTitle}>{t.dashboard.scanLabel}</Text>
                <Text style={styles.primaryCtaSub}>{t.dashboard.scanSub}</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color="rgba(255,255,255,0.7)"
              />
            </View>
          </PressableScale>
        </FadeIn>

        {/* AI insight — only when there's something concrete to say. */}
        {logs.length > 0 ? (
          <FadeIn index={10}>
            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <Text style={styles.insightTag}>{t.dashboard.aiInsight}</Text>
              </View>
              <Text style={styles.insightTitle}>아직 인사이트가 없습니다</Text>
              <Text style={styles.insightBody}>
                영양제를 등록하고 분석을 실행하면 맞춤 인사이트가 여기에 표시됩니다.
              </Text>
              <PressableScale onPress={() => router.push('/(tabs)/analysis')}>
                <View style={styles.insightAction}>
                  <Text style={styles.insightActionText}>분석 탭에서 시작하기</Text>
                  <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
                </View>
              </PressableScale>
              <Text style={styles.disclaimer}>참고용입니다</Text>
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SupplementRow({ log }: { log: SupplementLogWithEntries }) {
  const firstEntry = log.nutrient_entries[0];
  const dose = firstEntry
    ? `${firstEntry.quantity ?? ''} ${firstEntry.unit ?? ''}`.trim()
    : null;
  const { color, iconColor } = getSupplementColor(log.name);
  const meta = [dose, log.frequency].filter(Boolean).join(' · ');

  return (
    <PressableScale onPress={() => router.push('/nutrient-detail')}>
      <View style={styles.suppRow}>
        <View style={[styles.suppIcon, { backgroundColor: color }]}>
          <Ionicons name="medical" size={20} color={iconColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.suppName} numberOfLines={1}>{log.name}</Text>
          {meta ? (
            <Text style={styles.suppMeta} numberOfLines={1}>{meta}</Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.textTertiary} />
      </View>
    </PressableScale>
  );
}

/** Map analyzer focus-area codes to short Korean chip labels. */
function formatFocusArea(code: string): string {
  switch (code) {
    case 'sleep': return '수면';
    case 'hydration': return '수분';
    case 'caffeine': return '카페인';
    case 'training_volume': return '트레이닝 양';
    case 'training_intensity': return '트레이닝 강도';
    case 'stress': return '스트레스';
    case 'alcohol': return '음주';
    case 'stack_overlap': return '스택 중복';
    default: return code.replace(/_/g, ' ');
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  scroll: { paddingBottom: Spacing.xxl },

  bellBtn: {
    width: SIZE_BELL,
    height: SIZE_BELL,
    borderRadius: SIZE_BELL / 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: SIZE_AVATAR,
    height: SIZE_AVATAR,
    borderRadius: SIZE_AVATAR / 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Type.label12, color: '#fff', fontWeight: '700' },

  signalRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
  },

  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  sectionTitle: { ...Type.title20, color: Colors.textPrimary },
  sectionLink: { ...Type.label12, color: Colors.primary, fontWeight: '700' },

  carousel: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  chipRow: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.chip,
  },
  chipText: { ...Type.label12, color: Colors.textSecondary },

  skeletonStack: { paddingHorizontal: Spacing.lg },
  skeletonItem: {
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.sm,
  },
  emptyStack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  emptyStackText: { ...Type.body14, color: Colors.textSecondary },

  suppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  suppIcon: {
    width: SIZE_SUPP_ICON,
    height: SIZE_SUPP_ICON,
    borderRadius: SIZE_SUPP_ICON / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suppName: { ...Type.body16, color: Colors.textPrimary, fontWeight: '700' },
  suppMeta: { ...Type.caption11, color: Colors.textTertiary, marginTop: 2 },

  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.textPrimary,
    borderRadius: Radius.innerCard,
  },
  primaryCtaIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaTitle: { ...Type.body16, color: Colors.textInverse, fontWeight: '700' },
  primaryCtaSub: { ...Type.caption11, color: 'rgba(255,255,255,0.65)', marginTop: 2 },

  insightCard: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    padding: Spacing.md,
    backgroundColor: Colors.primaryMuted,
    borderRadius: Radius.innerCard,
    gap: Spacing.sm,
  },
  insightHeader: { flexDirection: 'row', alignItems: 'center' },
  insightTag: {
    ...Type.label12,
    color: Colors.primary,
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    fontWeight: '700',
  },
  insightTitle: { ...Type.title20, color: Colors.textPrimary },
  insightBody: { ...Type.body14, color: Colors.textSecondary },
  insightAction: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.xs },
  insightActionText: { ...Type.label12, color: Colors.primary, fontWeight: '700' },
  disclaimer: { ...Type.caption11, color: Colors.textTertiary, marginTop: Spacing.xs },
});
